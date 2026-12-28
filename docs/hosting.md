# Hosting: test site on Cloudflare Pages

**Decision (27 Dec 2026):** the owner chose to keep the test site **public** at https://india-monitor.pages.dev. Cloudflare Access can't protect a `pages.dev` address with a hand-made Zero Trust app (only domains in your own account), so the steps in section 6 below are not used. Safety while testing: SAMPLE alerts are never shown, a "Test version" strip says the news is sample, and search engines are asked not to list the site (noindex). Remove the noindex at launch, after the Survey of India boundary check.

The schedule (`.github/workflows/update-data.yml`) runs on GitHub for free and refreshes the data every 30 minutes (warnings) and every 3 hours (weather). Once the two secrets below exist, each run also rebuilds the site and sends it to **Cloudflare Pages**.

## Steps only you can do (about 10 minutes)

### 1. Free Cloudflare account
Sign up at https://dash.cloudflare.com/sign-up. The free plan is enough. No card is needed for Pages or for Access with up to 50 users.

### 2. Account ID
In the Cloudflare dashboard, open **Workers & Pages**. The **Account ID** is shown on the right. Copy it.

### 3. API token (the key GitHub uses to upload the site)
1. Profile icon → **My Profile** → **API Tokens** → **Create Token** → **Create Custom Token**.
2. Name: `india-monitor-github`.
3. Permissions: **Account** → **Cloudflare Pages** → **Edit**. Nothing else.
4. Account Resources: your account.
5. Create, then copy the token. It is shown only once. Never paste it into a chat, a file or the code.

### 4. Put both into GitHub as secrets
In the repo https://github.com/dramaticlove8/india-monitor → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:
- `CLOUDFLARE_API_TOKEN` = the token from step 3
- `CLOUDFLARE_ACCOUNT_ID` = the ID from step 2

### 5. First upload
Repo → **Actions** → **Update data** → **Run workflow** (choose "both"). When it finishes (about 10 minutes), the site is at **https://india-monitor.pages.dev**. It is public until step 6, so do step 6 straight away.

### 6. Login wall (Cloudflare Access)
1. Cloudflare dashboard → **Workers & Pages** → **india-monitor** → **Settings** → **General** → **Access policy** → **Enable**. This protects the preview links.
2. To protect the main address too: **Zero Trust** (left menu; pick the free plan if asked) → **Access** → **Applications** → **Add an application** → **Self-hosted**.
   - Application domain: `india-monitor.pages.dev`
   - Policy: **Allow**, rule **Emails** = your own email (plus anyone you want to share with)
3. Open https://india-monitor.pages.dev in a private window. It should ask for your email and send a one-time code.

## Reliable timer (Cloudflare Worker)

GitHub runs scheduled workflows only "best effort": on free accounts it often skips them for hours (on 27–28 Dec 2026 only 3 of about 30 planned runs happened). A small free Cloudflare Worker, `timer/worker.js`, asks GitHub to run "Update data" on the same timetable instead. GitHub's own schedule stays on as a backup; two runs never write at once, and the weather job never asks MET Norway again too early.

Steps only you can do (about 10 minutes):

1. **GitHub key for the timer.** github.com → your picture → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   - Name: `india-monitor-timer`. Expiration: up to 1 year (put a reminder to renew it).
   - Repository access: **Only select repositories** → `india-monitor`.
   - Permissions → Repository permissions → **Actions: Read and write**. Nothing else.
   - Generate, and copy the key (GitHub shows it once). Do not paste it anywhere except step 3.
2. **The Worker.** dash.cloudflare.com → Workers & Pages → Create → Worker → "Start with Hello World" → name `india-monitor-timer` → Deploy. Then **Edit code**, replace everything with the contents of `timer/worker.js`, and Deploy.
3. **The key, as a secret.** In the Worker: Settings → Variables and Secrets → Add → Type **Secret**, name `GH_TOKEN`, value = the key from step 1 → Deploy.
4. **The two times.** Settings → Trigger events (Triggers) → Add → Cron Trigger: `7,37 * * * *`, then add a second: `23 */3 * * *`. Times are UTC, the same as the workflow.

Check: in GitHub → Actions, new "Update data" runs appear at about :07 and :37 past each hour, marked as manually run (workflow_dispatch). In the Worker's Logs you see "Started Update data". If the key expires or is wrong, the log says "GitHub answered 401" and only GitHub's own (rare) schedule runs until it is renewed.

Cost: ₹0. Workers' free plan allows 100,000 requests a day and 5 cron triggers; this uses 2 triggers and about 56 requests a day.

## Good to know
- **Cost:** ₹0. GitHub Actions is free for public repos; Cloudflare Pages and Access (up to 50 users) are free.
- GitHub pauses scheduled workflows in a repo with no activity for 60 days. The data updates push to the `data` branch, but if the schedule ever stops, open **Actions** and turn it back on.
- Scheduled runs can start a few minutes late when GitHub is busy. That's normal.
- **To run by hand:** Actions → Update data → Run workflow.
