// Offline test for pipeline/farming.mjs (no network, no key): runs it on
// pipeline/fixtures/mandi-sample.json (28 real Agmarknet records) and checks the output.
// Run before pushing a change to the farming job:  node pipeline/farming-test.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const job = new URL('farming.mjs', import.meta.url);
const fixture = JSON.parse(readFileSync(new URL('fixtures/mandi-sample.json', import.meta.url), 'utf8'));
const dir = mkdtempSync(join(tmpdir(), 'farming-test-'));
const run = (records, out, now) => {
  const file = join(dir, `in-${now}.json`);
  writeFileSync(file, JSON.stringify({ readAt: `${now}T10:00:00Z`, records }));
  execFileSync(process.execPath, [fileURLToPath(job), '--offline', file, '--out', out, '--now', `${now}T12:00:00Z`], { stdio: 'pipe' });
  return JSON.parse(readFileSync(out, 'utf8'));
};
/** The fixture moved back n days, prices times f. */
const shifted = (n, f) => fixture.records.map((r) => {
  const [d, m, y] = r.arrival_date.split('/').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) - n * 86400e3);
  return { ...r, arrival_date: `${String(t.getUTCDate()).padStart(2, '0')}/${String(t.getUTCMonth() + 1).padStart(2, '0')}/${t.getUTCFullYear()}`, modal_price: Math.round(Number(r.modal_price) * f) };
});
let ok = 0;
const check = (name, fn) => {
  fn();
  ok++;
  console.log(`  ok  ${name}`);
};

try {
  const out = join(dir, 'farming.json');
  // A typing slip: wheat at ₹26 "per quintal" (really per kg) must be left out.
  const slip = { ...fixture.records.find((r) => r.commodity === 'Wheat'), market: 'Test APMC', modal_price: 26, min_price: 25, max_price: 27 };
  run(shifted(7, 0.9), out, '2026-12-21');
  const d = run([...fixture.records, slip], out, '2026-12-28');

  check('file shape', () => {
    assert.equal(d.sample, false);
    assert.equal(d.unit, 'INR per quintal');
    assert.ok(d.source.licence.includes('Government Open Data'));
    assert.ok(d.msp['RMS 2026-27'].url.startsWith('https://www.pib.gov.in/'));
  });
  check('state price is the median of the mandis', () => {
    const mp = d.states.MP.wheat;
    assert.ok(mp.markets >= 8, `MP wheat mandis: ${mp.markets}`);
    assert.ok(mp.modal > 2000 && mp.modal < 4000, `MP wheat ₹${mp.modal}`);
  });
  check('typing slip left out', () => {
    assert.ok(!d.states.MP.wheat.top.some((t) => t[0] === 'Test APMC'));
    assert.ok(d.states.MP.wheat.min > 100);
  });
  check('MSP by season and grade', () => {
    assert.deepEqual(d.states.MP.wheat.msp, [2585, '', 'RMS 2026-27']);
    assert.deepEqual(d.states.MH.tur.msp, [8450, '', 'KMS 2026-27']);
    assert.equal(d.states.AS.rice.msp, undefined); // no MSP for rice
  });
  check('grades far apart are split', () => {
    const hr = d.states.HR.paddy.grades;
    assert.ok(hr, 'Haryana paddy should split basmati from common');
    const common = hr.find((g) => g[0] === 'Common');
    assert.deepEqual(common[3], [2441, 'common', 'KMS 2026-27']);
    assert.equal(hr.find((g) => g[0] === 'Basmati')[3], undefined); // no MSP for basmati
    assert.ok(d.states.AS.rice.grades.length === 3);
  });
  check('tur spelled two ways is one grade', () => assert.equal(d.states.MH.tur.grades, undefined));
  check('history and week change', () => {
    const h = d.history.MP.wheat;
    assert.equal(h[0], '2026-12-21');
    assert.equal(h[1].length, 8);
    assert.ok(h[1][0] != null && h[1][7] != null);
    assert.ok(d.states.MP.wheat.wk > 5 && d.states.MP.wheat.wk < 15, `wk ${d.states.MP.wheat.wk}`);
  });
  check('districts matched to our map', () => {
    const names = d.states.MP.wheat.dist.map((x) => x[0]);
    assert.ok(names.length >= 5, names.join(', '));
    for (const x of d.states.MP.wheat.dist) assert.ok(x[3] > 68 && x[3] < 98 && x[4] > 6 && x[4] < 38);
  });
  check('all-India middle', () => assert.ok(d.national.wheat.modal > 2000 && d.national.wheat.states >= 1));
  check('prices-layer crops not in the farming file', () => assert.ok(!JSON.stringify(d.states).includes('onion')));

  // An early read next day: only two MP wheat mandis and the tur rows have reported so far.
  const next = shifted(-1, 1);
  const early = [...next.filter((r) => r.commodity === 'Wheat').slice(0, 2), ...next.filter((r) => r.commodity.includes('Tur'))];
  const e = run(early, out, '2026-12-29');
  check('early read keeps the states not in it yet', () => {
    assert.equal(e.states.AS.rice.date, '2026-12-28'); // kept, with its own date
    assert.ok(e.states.HR.paddy.grades);
    assert.equal(e.states.MP.wheat.date, '2026-12-29'); // fresh price replaces the kept one
    assert.equal(e.national.wheat.date, d.national.wheat.date); // thin read: last all-India price kept
    assert.equal(e.national.wheat.markets, d.national.wheat.markets);
  });
  // Eight days on, a price from 28 Dec is too old to keep.
  const late = run(early.map((r) => ({ ...r, arrival_date: '06/01/2027' })), out, '2027-01-06');
  check('kept prices drop out after maxAgeDays', () => {
    assert.equal(late.states.AS, undefined);
    assert.equal(late.national.wheat.date, '2027-01-06');
  });
  console.log(`Farming test: ${ok} checks passed.`);
} catch (err) {
  console.error(`Farming test FAILED after ${ok} checks:`, err.message);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
