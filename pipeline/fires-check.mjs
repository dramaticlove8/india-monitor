// Self-check after the fires job (fires layer). Reads the files the job wrote and prints a GitHub
// warning (::warning::) for anything that looks wrong, so problems show in the run's summary
// instead of going unnoticed. Changes no files and makes no requests; always exits 0.
//
//   node pipeline/fires-check.mjs
//
// Checks: fires.json is real and fresh, every satellite answered, detections are not near zero;
// yesterday's history is whole and not far below the week before; the always-hot grid is there
// and has recent nights; Delhi PM2.5 has a recent day.

import { existsSync, readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url);
const read = (p) => {
  const f = new URL(p, ROOT);
  if (!existsSync(f)) return null;
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return undefined;
  }
};
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const IST = 5.5 * HOUR;
const now = Date.now();
const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const problems = [];
const warn = (msg) => problems.push(msg);

const fires = read('web/public/data/fires.json');
if (!fires) warn(`fires.json is ${fires === null ? 'missing' : 'not valid JSON'}.`);
else {
  const age = (now - Date.parse(fires.generatedAt)) / HOUR;
  if (fires.sample) warn('fires.json is SAMPLE data.');
  if (age > 3) warn(`fires.json is ${age.toFixed(1)} hours old (the job runs every 30 minutes).`);
  const failed = (fires.satellites ?? []).filter((s) => !s.ok).map((s) => s.id);
  if (failed.length) warn(`FIRMS did not answer for ${failed.join(', ')}.`);
  if ((fires.total ?? 0) < 100) warn(`Only ${fires.total ?? 0} detections in 48 hours; India rarely has fewer than a few hundred.`);
  if (fires.columns?.length !== 12) warn(`fires.json has ${fires.columns?.length} columns, expected 12.`);
}

const hist = read('web/public/data/fires-history.json');
if (!hist) warn(`fires-history.json is ${hist === null ? 'missing' : 'not valid JSON'}.`);
else {
  const total = (d) => Object.values(hist.days[d]?.st ?? {}).reduce((s, c) => s + c[0], 0);
  const y = istDay(now - DAY);
  if (!hist.days[y]?.done) warn(`Yesterday (${y}) is not complete in the history (a satellite may have failed all day).`);
  else {
    const week = [];
    for (let i = 2; i <= 8; i++) {
      const d = istDay(now - i * DAY);
      if (hist.days[d]?.done) week.push(total(d));
    }
    week.sort((a, b) => a - b);
    const median = week[Math.floor(week.length / 2)] ?? 0;
    if (week.length >= 4 && median >= 500 && total(y) < median * 0.25)
      warn(`Yesterday had ${total(y)} detections against a median of ${median} the week before: check the satellites.`);
  }
  const pm = Object.keys(hist.delhiPm25 ?? {}).sort().at(-1);
  if (!pm || pm < istDay(now - 3 * DAY)) warn(`Delhi PM2.5: newest day is ${pm ?? 'none'} (Open-Meteo may be failing).`);
}

const dist = read('web/public/data/fires-districts.json');
if (!dist) warn(`fires-districts.json is ${dist === null ? 'missing' : 'not valid JSON'}.`);
else {
  const y = istDay(now - DAY);
  if (!dist.days?.[y]?.done) warn(`fires-districts.json: yesterday (${y}) is not complete.`);
  if (Object.keys(dist.days ?? {}).length > 92) warn(`fires-districts.json keeps ${Object.keys(dist.days).length} days (90 expected).`);
}

const hot = read('pipeline/data/fires-hot.json');
if (!hot) warn(`fires-hot.json is ${hot === null ? 'missing' : 'not valid JSON'}.`);
else {
  const cells = Object.values(hot.cells ?? {});
  const newest = Math.max(0, ...cells.map((l) => l.at(-1) ?? 0));
  const today = Math.floor((now + IST - 12 * HOUR) / DAY);
  if (cells.length < 2000) warn(`fires-hot.json has only ${cells.length} squares (about 7,000 expected); always-hot spots may be missed.`);
  if (today - newest > 3) warn(`fires-hot.json: newest night is ${today - newest} nights ago.`);
}

if (problems.length) for (const p of problems) console.log(`::warning title=Fires self-check::${p}`);
else console.log('Fires self-check: all fine.');
