# Hosting: private test site on Cloudflare Pages

The schedule (`.github/workflows/update-data.yml`) runs on GitHub for free and refreshes the data every 30 minutes (warnings) and every 3 hours (weather). Once the two secrets below exist, each run also rebuilds the site and sends it to **Cloudflare Pages**. A free **Cloudflare Access** login wall keeps the site private: only the email addresses you allow can open it.

Why private for now: the news stories are still SAMPLE, and the map boundaries must be checked against Survey of India before the site goes public.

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

## Good to know
- **Cost:** ₹0. GitHub Actions is free for public repos; Cloudflare Pages and Access (up to 50 users) are free.
- GitHub pauses scheduled workflows in a repo with no activity for 60 days. The data updates push to the `data` branch, but if the schedule ever stops, open **Actions** and turn it back on.
- Scheduled runs can start a few minutes late when GitHub is busy. That's normal.
- **To run by hand:** Actions → Update data → Run workflow.
