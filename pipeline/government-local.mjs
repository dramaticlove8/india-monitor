// Government updates: read the sources that refuse servers outside India, on the owner's own
// computer (government updates layer).
//
// Why: Tripura's press release site (ica.tripura.gov.in) answers requests from India but not
// GitHub's runners abroad (their runs end in "fetch failed"), while the same request with the same
// User-Agent naming this project works from the owner's connection in India. That is a location
// block, not a block on automated readers, so reading from India is ordinary access.
//
// What it does: runs `government.mjs --local-out`, which reads only those sources (page 1 of each
// list, once), and saves the rows as one new commit on the `government-data` branch (a normal push,
// never forced; only this job writes that branch). The "Update data" workflow still tries each
// source directly and uses these rows only when the direct read fails and they are under 36 hours old.
//
// It runs in its own clone of the repository (not the owner's working copy): each run resets that
// clone to origin/main, so it always uses the latest code. The clone is marked by a file named
// `.government-local`; without it the job stops before touching anything.
//
// Use:  node pipeline/government-local.mjs            (read and push)
//       node pipeline/government-local.mjs --dry-run  (read, but push nothing)
// Setup and the scheduled task: docs/government-sources.md, "Tripura from the owner's computer".
// Written for India Monitor; Node built-ins only.

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const BRANCH = 'government-data';
const FILE = 'government-local.json';
const TMP = fileURLToPath(new URL('../pipeline/.cache/government-local.json', import.meta.url));
const LOG = new URL('../pipeline/.cache/government-local.log', import.meta.url);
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
  if (!existsSync(new URL('../.government-local', import.meta.url))) {
    throw new Error(`${ROOT} is not this job's own clone (no .government-local file): nothing done`);
  }

  // 1. Latest code from main (this clone is only for this job, so a hard reset is safe).
  git('fetch', '-q', 'origin', 'main');
  git('reset', '-q', '--hard', 'origin/main');

  // 2. Read the India-only sources.
  mkdirSync(new URL('../pipeline/.cache/', import.meta.url), { recursive: true });
  const run = spawnSync(process.execPath, ['pipeline/government.mjs', '--local-out', TMP], { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) throw new Error(`government.mjs --local-out read nothing (exit ${run.status}): last rows kept`);

  // 3. Save the rows as one new commit on government-data (a normal push, never forced).
  const file = readFileSync(TMP, 'utf8');
  const data = JSON.parse(file);
  const counts = Object.entries(data.rows).map(([id, rows]) => `${id} ${rows.length}`).join(', ');
  const parent = tryGit('fetch', '-q', 'origin', `+${BRANCH}:refs/remotes/origin/${BRANCH}`) !== null
    ? git('rev-parse', `origin/${BRANCH}`)
    : null;
  const blob = execFileSync('git', ['-C', ROOT, 'hash-object', '-w', '--stdin'], { input: file, encoding: 'utf8' }).trim();
  const tree = execFileSync('git', ['-C', ROOT, 'mktree'], { input: `100644 blob ${blob}\t${FILE}\n`, encoding: 'utf8' }).trim();
  const message = `Government rows read in India ${data.generatedAt.slice(0, 16)}Z: ${counts}`;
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
