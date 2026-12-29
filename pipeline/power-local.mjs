// Daily power cuts update, run on the owner's own computer (power cuts layer).
//
// Why: Vidyut PRAVAH answers requests from India but refuses servers abroad: every run on
// GitHub's runners (US) failed with "fetch failed" on the first request (28-29 Dec 2026),
// while the same request from the owner's connection in India got the page. So, like the
// health layer (health-local.mjs), this job runs here from a Windows scheduled task and saves
// power.json on the `power-data` branch. The "Update data" workflow reads it from there on
// every run and puts it on the site. Only this job writes `power-data`.
//
// It runs in its own clone of the repository (not the owner's working copy): each run resets
// that clone to origin/main, so it always uses the latest code. The clone is marked by a file
// named `.power-local`; without it the job stops before touching anything.
//
// The task starts it several times a day; power.mjs itself stops at once when the file already
// has every state for yesterday, and nothing is pushed when the file did not change.
//
// Use:  node pipeline/power-local.mjs            (update and push)
//       node pipeline/power-local.mjs --dry-run  (update, but push nothing)
// Setup and the scheduled task: docs/power-cut-sources.md, "Daily update on the owner's computer".
// Written for India Monitor; Node built-ins only.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DATA_FILE = 'web/public/data/power.json';
const BRANCH = 'power-data';
const LOG = new URL('../pipeline/.cache/power-local.log', import.meta.url);
const dryRun = process.argv.includes('--dry-run');

const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();
const tryGit = (...args) => {
  try {
    return execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
};

function log(line) {
  const text = `${new Date().toISOString()} ${line}`;
  console.log(text);
  mkdirSync(new URL('./', LOG), { recursive: true });
  appendFileSync(LOG, text + '\n');
}

function main() {
  if (!existsSync(new URL('../.power-local', import.meta.url))) {
    throw new Error(`${ROOT} is not the power job's own clone (no .power-local file): nothing done`);
  }

  // 1. Latest code from main (this clone is only for this job, so a hard reset is safe).
  git('fetch', '-q', 'origin', 'main');
  git('reset', '-q', '--hard', 'origin/main');

  // 2. Start from the last saved power.json (it holds the 30-day history and tells the job
  //    whether yesterday is already done). The first time, the repository's starter file is used.
  const hasBranch = tryGit('fetch', '-q', 'origin', `+${BRANCH}:refs/remotes/origin/${BRANCH}`) !== null;
  const parent = hasBranch ? git('rev-parse', `origin/${BRANCH}`) : null;
  const last = parent ? tryGit('show', `${parent}:power.json`) : null;
  const dataUrl = new URL(`../${DATA_FILE}`, import.meta.url);
  if (last) writeFileSync(dataUrl, last + '\n');
  const before = readFileSync(dataUrl, 'utf8');

  // 3. The power job itself (reads Vidyut PRAVAH's home page and 32 state pages, 4 s apart).
  const run = spawnSync(process.execPath, ['pipeline/power.mjs'], { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) throw new Error(`power.mjs failed (exit ${run.status}): last power.json kept`);

  const file = readFileSync(dataUrl, 'utf8');
  if (parent && file === before) {
    log('power.json unchanged: nothing to push');
    return;
  }

  // 4. Save power.json as one new commit on the power-data branch (a normal push, never forced).
  const data = JSON.parse(file);
  const blob = execFileSync('git', ['-C', ROOT, 'hash-object', '-w', '--stdin'], { input: file, encoding: 'utf8' }).trim();
  const tree = execFileSync('git', ['-C', ROOT, 'mktree'], { input: `100644 blob ${blob}\tpower.json\n`, encoding: 'utf8' }).trim();
  const message = `Power data ${data.checkedAt.slice(0, 16)}Z: ${data.states.length} states for ${data.forDate}${data.complete ? '' : ` (not read: ${data.failed.join(', ')})`}, ${data.history.length} days kept`;
  const commit = git(
    '-c', 'user.name=dramaticlove8',
    '-c', 'user.email=189947278+dramaticlove8@users.noreply.github.com',
    'commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message,
  );
  if (dryRun) {
    log(`dry run: would push ${commit.slice(0, 7)} to ${BRANCH} (${message})`);
    return;
  }
  git('push', '-q', 'origin', `${commit}:refs/heads/${BRANCH}`);
  log(`pushed ${commit.slice(0, 7)} to ${BRANCH} (${message})`);
}

try {
  main();
} catch (err) {
  log(`failed: ${err.message}`);
  process.exit(1);
}
