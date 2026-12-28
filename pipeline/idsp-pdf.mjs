// Small PDF text reader for IDSP's weekly outbreak reports (health layer), written for India Monitor (no packages, Node built-ins only).
//
// It is made for simple PDFs such as the IDSP weekly outbreak reports (saved from
// Microsoft Word): TrueType/Type1 fonts with WinAnsi or Standard encoding, Flate-compressed
// page streams, optional object streams. It returns, page by page, every piece of text
// with its position on the page (x from the left, y from the top, in PDF points).
//
// It does NOT handle encrypted PDFs, CID (two-byte) fonts or scanned images. When a
// PDF is not readable, the caller gets an Error and keeps its last good data.

import { inflateSync } from 'node:zlib';

// Windows-1252 bytes 0x80–0x9F (the rest of WinAnsi is the same as Latin-1).
const WIN_ANSI_80 = [
  0x20ac, 0, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0, 0x017d, 0,
  0, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0, 0x017e, 0x0178,
];
const decodeByte = (c) => (c >= 0x80 && c <= 0x9f ? String.fromCharCode(WIN_ANSI_80[c - 0x80] || 0x20) : String.fromCharCode(c));

// ---------- tiny PDF object parser

class Lexer {
  constructor(buf, pos = 0) {
    this.b = buf;
    this.p = pos;
  }
  ws() {
    const b = this.b;
    for (;;) {
      const c = b[this.p];
      if (c === 0x25) {
        // % comment
        while (this.p < b.length && b[this.p] !== 0x0a && b[this.p] !== 0x0d) this.p++;
      } else if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00) this.p++;
      else return;
    }
  }
  // Returns one token: {t:'num'|'name'|'str'|'op'|'[',']','<<','>>', v}
  next() {
    this.ws();
    const b = this.b;
    if (this.p >= b.length) return null;
    const c = b[this.p];
    if (c === 0x5b) return this.p++, { t: '[' };
    if (c === 0x5d) return this.p++, { t: ']' };
    if (c === 0x3c && b[this.p + 1] === 0x3c) return (this.p += 2), { t: '<<' };
    if (c === 0x3e && b[this.p + 1] === 0x3e) return (this.p += 2), { t: '>>' };
    if (c === 0x7b || c === 0x7d) return this.p++, { t: 'op', v: String.fromCharCode(c) };
    if (c === 0x2f) {
      let s = '';
      this.p++;
      while (this.p < b.length && !isDelim(b[this.p])) {
        if (b[this.p] === 0x23) {
          s += String.fromCharCode(parseInt(String.fromCharCode(b[this.p + 1], b[this.p + 2]), 16));
          this.p += 3;
        } else s += String.fromCharCode(b[this.p++]);
      }
      return { t: 'name', v: s };
    }
    if (c === 0x28) return { t: 'str', v: this.literal() };
    if (c === 0x3c) {
      this.p++;
      let hex = '';
      while (this.p < b.length && b[this.p] !== 0x3e) {
        const ch = b[this.p++];
        if (/[0-9a-fA-F]/.test(String.fromCharCode(ch))) hex += String.fromCharCode(ch);
      }
      this.p++;
      if (hex.length % 2) hex += '0';
      const out = [];
      for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
      return { t: 'str', v: out };
    }
    let s = '';
    while (this.p < b.length && !isDelim(b[this.p])) s += String.fromCharCode(b[this.p++]);
    if (s === '') {
      this.p++;
      return this.next();
    }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return { t: 'num', v: Number(s) };
    return { t: 'op', v: s };
  }
  literal() {
    const b = this.b;
    const out = [];
    let depth = 0;
    this.p++;
    while (this.p < b.length) {
      let c = b[this.p++];
      if (c === 0x5c) {
        c = b[this.p++];
        const map = { 0x6e: 10, 0x72: 13, 0x74: 9, 0x62: 8, 0x66: 12 };
        if (map[c] !== undefined) out.push(map[c]);
        else if (c >= 0x30 && c <= 0x37) {
          let o = c - 0x30;
          for (let k = 0; k < 2 && b[this.p] >= 0x30 && b[this.p] <= 0x37; k++) o = o * 8 + (b[this.p++] - 0x30);
          out.push(o & 0xff);
        } else if (c === 0x0d) {
          if (b[this.p] === 0x0a) this.p++;
        } else if (c !== 0x0a) out.push(c);
      } else if (c === 0x28) {
        depth++;
        out.push(c);
      } else if (c === 0x29) {
        if (depth === 0) break;
        depth--;
        out.push(c);
      } else out.push(c);
    }
    return out;
  }
}
function isDelim(c) {
  return (
    c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00 ||
    c === 0x28 || c === 0x29 || c === 0x3c || c === 0x3e || c === 0x5b || c === 0x5d ||
    c === 0x7b || c === 0x7d || c === 0x2f || c === 0x25
  );
}

// Reads one value (number, name, string, array, dictionary, or reference "n g R").
function readValue(lx) {
  const tok = lx.next();
  if (!tok) return null;
  return valueFrom(lx, tok);
}
function valueFrom(lx, tok) {
  if (tok.t === '[') {
    const arr = [];
    for (;;) {
      const t = lx.next();
      if (!t || t.t === ']') return arr;
      arr.push(valueFrom(lx, t));
      fixRef(arr);
    }
  }
  if (tok.t === '<<') {
    const d = {};
    for (;;) {
      const k = lx.next();
      if (!k || k.t === '>>') return d;
      const save = lx.p;
      const v = readValue(lx);
      // reference?
      const save2 = lx.p;
      if (typeof v === 'number') {
        const g = lx.next();
        const r = g && g.t === 'num' ? lx.next() : null;
        if (g && g.t === 'num' && r && r.t === 'op' && r.v === 'R') {
          d[k.v] = { ref: v };
          continue;
        }
        lx.p = save2;
      }
      void save;
      d[k.v] = v;
    }
  }
  if (tok.t === 'num') return tok.v;
  if (tok.t === 'name') return { name: tok.v };
  if (tok.t === 'str') return { str: tok.v };
  if (tok.t === 'op') {
    if (tok.v === 'true') return true;
    if (tok.v === 'false') return false;
    if (tok.v === 'null') return null;
    return { op: tok.v };
  }
  return null;
}
// In arrays, "n g R" arrives as three items: fold them into one reference.
function fixRef(arr) {
  const n = arr.length;
  if (n >= 3 && arr[n - 1] && arr[n - 1].op === 'R' && typeof arr[n - 2] === 'number' && typeof arr[n - 3] === 'number') {
    arr.splice(n - 3, 3, { ref: arr[n - 3] });
  }
}

// ---------- the document

export function readPdf(buf) {
  const text = buf.toString('latin1');
  if (!text.startsWith('%PDF-')) throw new Error('not a PDF file');
  if (/\/Encrypt\s/.test(text)) throw new Error('PDF is encrypted');

  // 1. Plain objects: "n 0 obj". Later copies (incremental updates) win.
  const objs = new Map(); // num -> {dict|value, streamStart, streamDict}
  const re = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(text))) {
    const num = Number(m[1]);
    const lx = new Lexer(buf, m.index + m[0].length);
    const value = readValue(lx);
    const after = new Lexer(buf, lx.p);
    const t = after.next();
    let stream = null;
    if (t && t.t === 'op' && t.v === 'stream') {
      let p = after.p;
      if (buf[p] === 0x0d) p++;
      if (buf[p] === 0x0a) p++;
      stream = p;
    }
    objs.set(num, { value, stream });
  }

  const get = (v) => {
    let guard = 0;
    while (v && typeof v === 'object' && 'ref' in v && guard++ < 20) {
      const o = objs.get(v.ref);
      v = o ? o.value : null;
    }
    return v;
  };

  const streamBytes = (num) => {
    const o = objs.get(num);
    if (!o || o.stream == null) return null;
    const d = o.value || {};
    let len = get(d.Length);
    let raw;
    if (typeof len === 'number' && o.stream + len <= buf.length) raw = buf.subarray(o.stream, o.stream + len);
    else {
      const end = buf.indexOf('endstream', o.stream, 'latin1');
      raw = buf.subarray(o.stream, end < 0 ? buf.length : end);
    }
    const filters = [].concat(get(d.Filter) || []).map((f) => get(f)?.name);
    for (const f of filters) {
      if (f === 'FlateDecode') {
        try {
          raw = inflateSync(raw);
        } catch {
          raw = inflateSync(raw, { finishFlush: 2 }); // Z_SYNC_FLUSH: take what is readable
        }
      } else if (f) throw new Error(`PDF filter ${f} not supported`);
    }
    return raw;
  };

  // 2. Objects inside object streams.
  for (const [num, o] of [...objs]) {
    const d = o.value;
    if (!d || get(d.Type)?.name !== 'ObjStm' || o.stream == null) continue;
    const data = streamBytes(num);
    const n = get(d.N);
    const first = get(d.First);
    const lx = new Lexer(data, 0);
    const heads = [];
    for (let i = 0; i < n; i++) heads.push([lx.next().v, lx.next().v]);
    for (const [onum, off] of heads) {
      // a plain object with the same number wins (Word PDFs never have both)
      if (objs.has(onum) && objs.get(onum).inStream === undefined) continue;
      const v = readValue(new Lexer(data, first + off));
      objs.set(onum, { value: v, stream: null, inStream: num });
    }
  }

  // 3. Page tree, in reading order.
  let root = null;
  for (const o of objs.values()) {
    const d = o.value;
    if (d && get(d.Type)?.name === 'Catalog') root = d;
  }
  if (!root) throw new Error('PDF has no catalog');
  const pages = [];
  const walk = (node, inherited, depth) => {
    node = get(node);
    if (!node || depth > 50) return;
    const res = node.Resources ? get(node.Resources) : inherited.res;
    const box = node.MediaBox ? get(node.MediaBox) : inherited.box;
    if (get(node.Type)?.name === 'Pages') {
      for (const k of get(node.Kids) || []) walk(k, { res, box }, depth + 1);
    } else pages.push({ node, res, box });
  };
  walk(root.Pages, { res: null, box: [0, 0, 612, 792] }, 0);

  // 4. Text of each page.
  return pages.map(({ node, res, box }) => {
    const contents = [].concat(get(node.Contents) ? node.Contents : []);
    const list = Array.isArray(get(node.Contents)) ? get(node.Contents) : contents;
    const parts = [];
    for (const c of list) {
      const num = c && c.ref;
      const bytes = num != null ? streamBytes(num) : null;
      if (bytes) parts.push(bytes);
    }
    const height = (get(box)?.[3] ?? 792) - (get(box)?.[1] ?? 0);
    const fonts = fontTable(get(res)?.Font ? get(get(res).Font) : {}, get);
    const xobjs = get(res)?.XObject ? get(get(res).XObject) : {};
    const runs = [];
    for (const p of parts) runText(p, fonts, height, runs, xobjs, get, streamBytes, 0, [1, 0, 0, 1, 0, 0]);
    return { width: get(box)?.[2] ?? 612, height, runs };
  });
}

// Each font: how to turn its bytes into letters (simple fonts only), and character widths.
function fontTable(fontDict, get) {
  const out = {};
  for (const [name, ref] of Object.entries(fontDict || {})) {
    const f = get(ref) || {};
    const sub = get(f.Subtype)?.name;
    const widths = get(f.Widths) || [];
    const firstChar = get(f.FirstChar) ?? 0;
    const desc = get(f.FontDescriptor) || {};
    out[name] = {
      cid: sub === 'Type0',
      widths: (c) => {
        const w = get(widths[c - firstChar]);
        return typeof w === 'number' ? w : get(desc.MissingWidth) || 500;
      },
    };
  }
  return out;
}

const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

// Runs one content stream and collects text pieces {x, y, size, text, w}.
function runText(bytes, fonts, pageH, runs, xobjs, get, streamBytes, depth, startCtm) {
  const lx = new Lexer(bytes, 0);
  const stack = [];
  let ctm = startCtm;
  const gstack = [];
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let font = null;
  let size = 12;
  let leading = 0;
  let charSp = 0;
  let wordSp = 0;
  let hscale = 1;
  let rise = 0;
  let bt = 0;
  const mcStack = [];

  const show = (str) => {
    if (!font || font.cid) return;
    let textOut = '';
    let adv = 0;
    for (const c of str) {
      textOut += decodeByte(c);
      adv += (font.widths(c) / 1000) * size + charSp + (c === 32 ? wordSp : 0);
    }
    adv *= hscale;
    const m = mul(mul([1, 0, 0, 1, 0, rise], tm), ctm);
    const scaleX = Math.hypot(m[0], m[1]) || 1;
    const sizeOnPage = size * (Math.hypot(m[2], m[3]) || 1);
    runs.push({ x: m[4], y: pageH - m[5], size: sizeOnPage, text: textOut, w: adv * scaleX, n: runs.length, bt, mc: mcStack.findLast((v) => v != null) ?? null });
    tm = mul([1, 0, 0, 1, adv, 0], tm);
  };

  for (;;) {
    const tok = lx.next();
    if (!tok) break;
    if (tok.t !== 'op') {
      if (tok.t === '[') {
        const arr = [];
        for (;;) {
          const t = lx.next();
          if (!t || t.t === ']') break;
          arr.push(t.t === 'str' ? { str: t.v } : t.v);
        }
        stack.push(arr);
      } else if (tok.t === '<<') {
        // inline dictionary (marked content properties): keep only its MCID
        let d = 1;
        let mcidNext = false;
        let found = null;
        while (d > 0) {
          const t = lx.next();
          if (!t) break;
          if (t.t === '<<') d++;
          else if (t.t === '>>') d--;
          else if (t.t === 'name' && t.v === 'MCID') mcidNext = true;
          else if (mcidNext && t.t === 'num') {
            found = t.v;
            mcidNext = false;
          }
        }
        stack.push({ mcid: found });
      } else stack.push(tok.t === 'str' ? { str: tok.v } : tok.v);
      continue;
    }
    const op = tok.v;
    const a = stack.splice(0);
    switch (op) {
      case 'q': gstack.push(ctm); break;
      case 'Q': ctm = gstack.pop() || ctm; break;
      case 'cm': ctm = mul(a.slice(-6), ctm); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; bt++; break;
      case 'BDC': mcStack.push(a[1]?.mcid ?? null); break;
      case 'BMC': mcStack.push(null); break;
      case 'EMC': mcStack.pop(); break;
      case 'Tf': font = fonts[a[0]] || null; size = a[1]; break;
      case 'Tc': charSp = a[0]; break;
      case 'Tw': wordSp = a[0]; break;
      case 'Tz': hscale = a[0] / 100; break;
      case 'TL': leading = a[0]; break;
      case 'Ts': rise = a[0]; break;
      case 'Tm': tm = tlm = a.slice(-6); break;
      case 'Td': tm = tlm = mul([1, 0, 0, 1, a[0], a[1]], tlm); break;
      case 'TD': leading = -a[1]; tm = tlm = mul([1, 0, 0, 1, a[0], a[1]], tlm); break;
      case 'T*': tm = tlm = mul([1, 0, 0, 1, 0, -leading], tlm); break;
      case 'Tj': if (a[0]?.str) show(a[0].str); break;
      case "'": tm = tlm = mul([1, 0, 0, 1, 0, -leading], tlm); if (a[0]?.str) show(a[0].str); break;
      case '"': wordSp = a[0]; charSp = a[1]; tm = tlm = mul([1, 0, 0, 1, 0, -leading], tlm); if (a[2]?.str) show(a[2].str); break;
      case 'TJ':
        for (const item of a[0] || []) {
          if (item && item.str) show(item.str);
          else if (typeof item === 'number') tm = mul([1, 0, 0, 1, (-item / 1000) * size * hscale, 0], tm);
        }
        break;
      case 'Do': {
        const name = a[0];
        const ref = xobjs?.[name];
        const x = get(ref);
        if (depth < 3 && x && get(x.Subtype)?.name === 'Form' && ref.ref != null) {
          const inner = streamBytes(ref.ref);
          const xm = get(x.Matrix) || [1, 0, 0, 1, 0, 0];
          const xres = get(x.Resources) || {};
          if (inner) runText(inner, xres.Font ? fontTable(get(xres.Font), get) : fonts, pageH, runs, get(xres.XObject) || xobjs, get, streamBytes, depth + 1, mul(xm, ctm));
        }
        break;
      }
      case 'BI': {
        // inline image: skip to EI
        const end = bytes.indexOf('EI', lx.p, 'latin1');
        lx.p = end < 0 ? bytes.length : end + 2;
        break;
      }
      default: break;
    }
  }
}

// Joins the pieces of one page into lines (same baseline), each a list of words with
// their x position. Pieces closer than `gap` points join into one word group.
export function pageLines(page, { yTol = 2 } = {}) {
  const runs = page.runs.filter((r) => r.text.trim() !== '' || r.text === ' ');
  runs.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const r of runs) {
    let line = lines.find((l) => Math.abs(l.y - r.y) <= yTol);
    if (!line) lines.push((line = { y: r.y, runs: [] }));
    line.runs.push(r);
  }
  for (const l of lines) l.runs.sort((a, b) => a.x - b.x);
  lines.sort((a, b) => a.y - b.y);
  return lines;
}
