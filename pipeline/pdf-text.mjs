// A small PDF text reader, written for India Monitor (no outside libraries).
// It is made for simple table PDFs such as PPAC's daily price sheets (saved from
// Excel): it finds each page's text pieces and where they sit, so a table can be
// rebuilt row by row. It does not draw anything and ignores pictures.
//
//   import { pdfText, pdfRows } from './pdf-text.mjs';
//   const pages = pdfText(buffer);      // [[{ x, y, s }, ...], ...] one list per page
//   const rows = pdfRows(pages[0]);     // [['Date', 'Delhi', ...], ...] top to bottom
//
// What it reads: objects in the file body and in compressed object streams
// (/ObjStm), FlateDecode streams, page trees, fonts with a /ToUnicode map
// (one-byte and two-byte codes), and the text operators BT ET Tf Tm Td TD T* Tj TJ ' "
// with the cm matrix. Anything else is skipped.

import { inflateSync } from 'node:zlib';

// ---------- a tiny PDF value parser

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));

class Ref {
  constructor(n) {
    this.n = n;
  }
}

/** Parses PDF values from a byte buffer, starting at `pos`. */
class Lexer {
  constructor(buf, pos = 0) {
    this.b = buf;
    this.p = pos;
  }
  skip() {
    const b = this.b;
    for (;;) {
      while (this.p < b.length && WS.has(b[this.p])) this.p++;
      if (b[this.p] === 0x25) {
        while (this.p < b.length && b[this.p] !== 10 && b[this.p] !== 13) this.p++;
      } else return;
    }
  }
  /** One token: a value, or { op } for an operator / keyword. */
  token() {
    this.skip();
    const b = this.b;
    if (this.p >= b.length) return null;
    const c = b[this.p];
    if (c === 0x2f) {
      // /Name
      let s = '';
      this.p++;
      while (this.p < b.length && !WS.has(b[this.p]) && !DELIM.has(b[this.p])) {
        if (b[this.p] === 0x23) {
          s += String.fromCharCode(parseInt(String.fromCharCode(b[this.p + 1], b[this.p + 2]), 16));
          this.p += 3;
        } else s += String.fromCharCode(b[this.p++]);
      }
      return { name: s };
    }
    if (c === 0x28) return { str: this.literal() };
    if (c === 0x3c) {
      if (b[this.p + 1] === 0x3c) {
        this.p += 2;
        return { op: '<<' };
      }
      return { str: this.hex() };
    }
    if (c === 0x3e && b[this.p + 1] === 0x3e) {
      this.p += 2;
      return { op: '>>' };
    }
    if (c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d) {
      this.p++;
      return { op: String.fromCharCode(c) };
    }
    let s = '';
    while (this.p < b.length && !WS.has(b[this.p]) && !DELIM.has(b[this.p])) s += String.fromCharCode(b[this.p++]);
    if (s === '') {
      this.p++; // a stray delimiter
      return this.token();
    }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return { num: Number(s) };
    return { op: s };
  }
  literal() {
    const b = this.b;
    const out = [];
    let depth = 0;
    this.p++;
    while (this.p < b.length) {
      const c = b[this.p++];
      if (c === 0x5c) {
        const n = b[this.p++];
        const esc = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }[n];
        if (esc !== undefined) out.push(esc);
        else if (n >= 0x30 && n <= 0x37) {
          let o = n - 0x30;
          for (let i = 0; i < 2 && b[this.p] >= 0x30 && b[this.p] <= 0x37; i++) o = o * 8 + (b[this.p++] - 0x30);
          out.push(o & 255);
        } else if (n === 13) {
          if (b[this.p] === 10) this.p++;
        } else if (n !== 10) out.push(n);
      } else if (c === 0x28) {
        depth++;
        out.push(c);
      } else if (c === 0x29) {
        if (depth === 0) break;
        depth--;
        out.push(c);
      } else out.push(c);
    }
    return Buffer.from(out);
  }
  hex() {
    const b = this.b;
    let s = '';
    this.p++;
    while (this.p < b.length && b[this.p] !== 0x3e) {
      if (!WS.has(b[this.p])) s += String.fromCharCode(b[this.p]);
      this.p++;
    }
    this.p++;
    if (s.length % 2) s += '0';
    return Buffer.from(s, 'hex');
  }
  /** A full value (dicts, arrays, refs). */
  value(tok = this.token()) {
    if (!tok) return null;
    if (tok.op === '<<') {
      const d = {};
      for (;;) {
        const k = this.token();
        if (!k || k.op === '>>') return d;
        if (k.name !== undefined) d[k.name] = this.value();
      }
    }
    if (tok.op === '[') {
      const a = [];
      for (;;) {
        const t = this.token();
        if (!t || t.op === ']') return a;
        a.push(this.value(t));
      }
    }
    if (tok.num !== undefined) {
      // "12 0 R" is a reference
      const save = this.p;
      const t2 = this.token();
      if (t2?.num !== undefined && Number.isInteger(tok.num)) {
        const t3 = this.token();
        if (t3?.op === 'R') return new Ref(tok.num);
      }
      this.p = save;
      return tok.num;
    }
    if (tok.name !== undefined) return '/' + tok.name;
    if (tok.str !== undefined) return tok.str;
    if (tok.op === 'true') return true;
    if (tok.op === 'false') return false;
    if (tok.op === 'null') return null;
    return tok;
  }
}

// ---------- reading the file's objects

function indexOf(buf, text, from) {
  return buf.indexOf(Buffer.from(text, 'latin1'), from);
}

/** All objects: number → { dict or value, stream (raw bytes) }. */
function readObjects(buf) {
  const objs = new Map();
  const head = /(\d+)\s+(\d+)\s+obj\b/g;
  const s = buf.toString('latin1');
  let m;
  while ((m = head.exec(s))) {
    const lx = new Lexer(buf, m.index + m[0].length);
    const val = lx.value();
    const o = { val };
    const after = lx.p;
    lx.skip();
    if (s.startsWith('stream', lx.p)) {
      let start = lx.p + 6;
      if (buf[start] === 13) start++;
      if (buf[start] === 10) start++;
      let len = val && typeof val.Length === 'number' ? val.Length : -1;
      let end = len >= 0 ? start + len : -1;
      if (end < 0 || !s.startsWith('endstream', skipWs(buf, end))) end = indexOf(buf, 'endstream', start);
      o.stream = buf.subarray(start, end);
      head.lastIndex = end;
    } else head.lastIndex = after;
    objs.set(Number(m[1]), o);
  }
  // Compressed object streams
  for (const o of [...objs.values()]) {
    if (o.val?.Type !== '/ObjStm' || !o.stream) continue;
    const data = decode(o);
    const lx = new Lexer(data);
    const pairs = [];
    for (let i = 0; i < o.val.N; i++) pairs.push([lx.value(), lx.value()]);
    for (const [num, off] of pairs) {
      if (objs.has(num)) continue;
      objs.set(num, { val: new Lexer(data, o.val.First + off).value() });
    }
  }
  return objs;
}

function skipWs(buf, p) {
  while (p < buf.length && WS.has(buf[p])) p++;
  return p;
}

function decode(o) {
  const f = o.val?.Filter;
  const filters = Array.isArray(f) ? f : f ? [f] : [];
  let data = o.stream;
  for (const x of filters) {
    if (x === '/FlateDecode') data = inflateSync(data);
    else return Buffer.alloc(0); // other filters (pictures) are not needed for text
  }
  return data;
}

// ---------- fonts

/** A font's code length (1 or 2 bytes) and its code → text map. */
function readFont(font, get) {
  const two = font.Subtype === '/Type0';
  const map = new Map();
  const tu = get(font.ToUnicode);
  if (tu && tu.stream) {
    const s = decode(tu).toString('latin1');
    const hexStr = (h) => {
      const b = Buffer.from(h, 'hex');
      let out = '';
      for (let i = 0; i + 1 < b.length; i += 2) out += String.fromCharCode(b.readUInt16BE(i));
      return out;
    };
    for (const blk of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const p of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(parseInt(p[1], 16), hexStr(p[2]));
    }
    for (const blk of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const p of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]*>)/g)) {
        const lo = parseInt(p[1], 16);
        const hi = parseInt(p[2], 16);
        if (p[3].startsWith('[')) {
          [...p[3].matchAll(/<([0-9a-fA-F]*)>/g)].forEach((q, i) => map.set(lo + i, hexStr(q[1])));
        } else {
          const base = Buffer.from(p[3].slice(1, -1), 'hex');
          for (let c = lo; c <= hi; c++) {
            const b = Buffer.from(base);
            b.writeUInt16BE(b.readUInt16BE(b.length - 2) + (c - lo), b.length - 2);
            map.set(c, hexStr(b.toString('hex')));
          }
        }
      }
    }
  }
  return {
    text(bytes) {
      let out = '';
      if (two) {
        for (let i = 0; i + 1 < bytes.length; i += 2) {
          const c = bytes.readUInt16BE(i);
          out += map.get(c) ?? '';
        }
      } else {
        for (const c of bytes) out += map.get(c) ?? String.fromCharCode(c);
      }
      return out;
    },
  };
}

// ---------- pages

const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

/** Every page's text pieces, in page order: [{ x, y, s }] with y measured from the top of the page. */
export function pdfText(buf) {
  const objs = readObjects(buf);
  const get = (v) => (v instanceof Ref ? (objs.get(v.n) ?? null) : v ? { val: v } : null);
  const val = (v) => get(v)?.val ?? null;

  const catalog = [...objs.values()].find((o) => o.val?.Type === '/Catalog');
  if (!catalog) throw new Error('PDF: no catalog');
  const pages = [];
  const walk = (node, inherited) => {
    const n = val(node);
    if (!n) return;
    const res = n.Resources ?? inherited.res;
    const box = n.MediaBox ?? inherited.box;
    if (n.Type === '/Pages') for (const k of val(n.Kids) ?? []) walk(k, { res, box });
    else if (n.Type === '/Page') pages.push({ n, res: val(res), box: val(box) });
  };
  walk(catalog.val.Pages, {});

  return pages.map(({ n, res, box }) => {
    const top = Array.isArray(box) ? box[3] : 792;
    const fontsDict = val(res?.Font) ?? {};
    const fonts = {};
    for (const [k, v] of Object.entries(fontsDict)) fonts[k] = readFont(val(v) ?? {}, (x) => get(x));
    const contents = Array.isArray(val(n.Contents)) ? val(n.Contents) : [n.Contents];
    const data = Buffer.concat(contents.map((c) => {
      const o = get(c);
      return o?.stream ? decode(o) : Buffer.alloc(0);
    }).flatMap((b) => [b, Buffer.from('\n')]));
    return readContent(data, fonts, top);
  });
}

function readContent(data, fonts, top) {
  const out = [];
  const lx = new Lexer(data);
  const stack = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const gstack = [];
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let font = null;
  let size = 1;
  let leading = 0;
  const show = (bytes) => {
    if (!font) return;
    const s = font.text(bytes);
    if (!s.trim()) return;
    const m = mul(tm, ctm);
    out.push({ x: m[4], y: top - m[5], s, size: size * Math.hypot(m[2], m[3]) });
  };
  const nextLine = (tx, ty) => {
    tlm = mul([1, 0, 0, 1, tx, ty], tlm);
    tm = tlm;
  };
  for (;;) {
    const t = lx.token();
    if (!t) break;
    if (t.op === undefined || t.op === '[' || t.op === '<<') {
      stack.push(t.op === '[' || t.op === '<<' ? lx.value(t) : t.num ?? t.str ?? (t.name !== undefined ? '/' + t.name : t));
      continue;
    }
    const a = stack.splice(0);
    switch (t.op) {
      case 'q': gstack.push(ctm); break;
      case 'Q': ctm = gstack.pop() ?? [1, 0, 0, 1, 0, 0]; break;
      case 'cm': ctm = mul(a.slice(-6), ctm); break;
      case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; break;
      case 'Tf': font = fonts[String(a[0]).slice(1)] ?? null; size = a[1] ?? 1; break;
      case 'TL': leading = a[0]; break;
      case 'Tm': tm = tlm = a.slice(-6); break;
      case 'Td': nextLine(a[0], a[1]); break;
      case 'TD': leading = -a[1]; nextLine(a[0], a[1]); break;
      case 'T*': nextLine(0, -leading); break;
      case 'Tj': if (Buffer.isBuffer(a[0])) show(a[0]); break;
      case "'": nextLine(0, -leading); if (Buffer.isBuffer(a[0])) show(a[0]); break;
      case '"': nextLine(0, -leading); if (Buffer.isBuffer(a[2])) show(a[2]); break;
      case 'TJ': {
        const parts = Array.isArray(a[0]) ? a[0] : [];
        const bytes = Buffer.concat(parts.filter((p) => Buffer.isBuffer(p)));
        show(bytes);
        break;
      }
      case 'BI': {
        // inline picture: skip to EI
        const e = indexOf(data, 'EI', lx.p);
        lx.p = e < 0 ? data.length : e + 2;
        break;
      }
      default: break;
    }
  }
  return out;
}

/** Text pieces grouped into rows (same height on the page), each row left to right. */
export function pdfRows(items, tolerance = 2) {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const it of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(row.y - it.y) <= tolerance) row.items.push(it);
    else rows.push({ y: it.y, items: [it] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.x - b.x).map((i) => i.s.trim()));
}
