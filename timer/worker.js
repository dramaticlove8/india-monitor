// India Monitor timer: a free Cloudflare Worker that asks GitHub to run the
// "Update data" workflow on time. GitHub's own schedule is best effort and on
// free accounts often skips runs for hours; this keeps the site's data fresh.
//
// Cron Triggers (set in the Worker's Settings → Triggers, times are UTC):
//   7,37 * * * *    → job "warnings" (every 30 minutes; also news, outages, air quality,
//                      earthquakes, fires, which run on every job)
//   23 */3 * * *    → job "forecast" (city and district weather, every 3 hours)
// The same times as the schedule in .github/workflows/update-data.yml, which stays on
// as a backup. Two runs never write at once (the workflow's concurrency group), and the
// weather job never asks MET Norway again before its Expires time.
//
// Secret (Settings → Variables and Secrets): GH_TOKEN = a fine-grained GitHub token,
// only for the india-monitor repository, permission "Actions: Read and write".
// The token is never written in this file.

const DISPATCH_URL =
  'https://api.github.com/repos/dramaticlove8/india-monitor/actions/workflows/update-data.yml/dispatches';

export default {
  async scheduled(event, env, ctx) {
    const job = event.cron === '23 */3 * * *' ? 'forecast' : 'warnings';
    ctx.waitUntil(runWorkflow(env, job));
  },

  // Opening the Worker's address shows only this line; it starts nothing.
  async fetch() {
    return new Response('India Monitor timer: starts the data update on schedule.\n', {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  },
};

async function runWorkflow(env, job) {
  if (!env.GH_TOKEN) throw new Error('GH_TOKEN secret is missing');
  const res = await fetch(DISPATCH_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'india-monitor-timer',
    },
    body: JSON.stringify({ ref: 'main', inputs: { job } }),
  });
  // GitHub answers 204 (no content) when the run was started.
  if (res.status !== 204) throw new Error(`GitHub answered ${res.status}: ${await res.text()}`);
  console.log(`Started "Update data" (job: ${job})`);
}
