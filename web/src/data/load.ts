import type { Alert, AppData, MarketData, Story } from './types';

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(`./data/${file}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${file} (${res.status})`);
  return (await res.json()) as T;
}

/** Loads everything the page needs. Sample files now; pipeline output later. */
export async function loadData(): Promise<AppData> {
  const [stories, alerts, market] = await Promise.all([
    getJson<{ sample: boolean; generatedAt: string; stories: Story[] }>('stories.json'),
    getJson<{ sample: boolean; alerts: Alert[] }>('alerts.json'),
    getJson<MarketData>('market.json'),
  ]);

  return {
    sample: stories.sample || alerts.sample || market.sample,
    generatedAt: stories.generatedAt,
    stories: [...stories.stories].sort((a, b) => a.rank - b.rank),
    // SAMPLE alerts are never shown: on a public site a made-up "Official warning"
    // could be screenshotted and shared as real. Real official weather warnings
    // (SACHET) show on the map's Weather layer.
    alerts: alerts.sample ? [] : alerts.alerts,
    market,
  };
}

/** Alerts whose official time has not ended. Expired alerts are never shown. */
export function activeAlerts(alerts: Alert[], now = new Date()): Alert[] {
  return alerts.filter((a) => new Date(a.expiresAt).getTime() > now.getTime());
}
