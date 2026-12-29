// Weekly health update, run on the owner's own computer (health layer).
//
// Why: IDSP's site answers requests from India but refuses servers abroad with
// HTTP 403: GitHub's runners (US) and Cloudflare Workers (tested 29 Dec 2026, Paris)
// both get 403, while the same request from the owner's connection in India gets the
// page. So this job runs here, once a week, from a Windows scheduled task, and saves
// health.json on the `health-data` branch. The "Update data" workflow reads it from
// there on every run and puts it on the site. Only this job writes `health-data`.
//
// It runs in its own clone of the repository (not the owner's working copy): each
// run resets that clone to origin/main, so it always uses the latest code. The clone
// is marked by a file named `.health-local`; without it the job stops before
// touching anything.
//
// Use:  node pipeline/health-local.mjs            (update and push)
//       node pipeline/health-local.mjs --dry-run  (update, but push nothing)
// Setup and the scheduled task: docs/health-sources.md, "Weekly update on the owner's computer".
// Written for India Monitor; Node built-ins only.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DATA_FILE = 'web/public/data/health.json';
const BRANCH = 'health-data';
const LOG = new URL('../pipeline/.cache/health-local.log', import.meta.url);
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
  if (!existsSync(new URL('../.health-local', import.meta.url))) {
    throw new Error(`${ROOT} is not the health job's own clone (no .health-local file): nothing done`);
  }

  // 1. Latest code from main (this clone is only for this job, so a hard reset is safe).
  git('fetch', '-q', 'origin', 'main');
  git('reset', '-q', '--hard', 'origin/main');

  // 2. Start from the last saved health.json, so the job knows which reports it has.
  //    (the first time, before health-data exists, from the workflow's data branch)
  const hasBranch = tryGit('fetch', '-q', 'origin', `+${BRANCH}:refs/remotes/origin/${BRANCH}`) !== null;
  const parent = hasBranch ? git('rev-parse', `origin/${BRANCH}`) : null;
  let last = parent ? tryGit('show', `${parent}:health.json`) : null;
  if (!last && tryGit('fetch', '-q', 'origin', '+data:refs/remotes/origin/data') !== null) {
    last = tryGit('show', 'origin/data:health.json');
  }
  if (last) writeFileSync(new URL(`../${DATA_FILE}`, import.meta.url), last + '\n');

  // 3. The health job itself (reads IDSP's list page; downloads only reports it hasn't got).
  const run = spawnSync(process.execPath, ['pipeline/health.mjs'], { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) throw new Error(`health.mjs failed (exit ${run.status}): last health.json kept`);

  // 4. Save health.json as one new commit on the health-data branch (a normal push, never forced).
  const file = readFileSync(new URL(`../${DATA_FILE}`, import.meta.url), 'utf8');
  const data = JSON.parse(file);
  const weeks = data.reports.map((r) => r.week).join(', ');
  const blob = execFileSync('git', ['-C', ROOT, 'hash-object', '-w', '--stdin'], { input: file, encoding: 'utf8' }).trim();
  const tree = execFileSync('git', ['-C', ROOT, 'mktree'], { input: `100644 blob ${blob}\thealth.json\n`, encoding: 'utf8' }).trim();
  const message = `Health data ${data.updated.slice(0, 16)}Z: ${data.items.length} outbreaks, IDSP weeks ${weeks}`;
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
