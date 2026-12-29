import type { Lang } from '../data/types';
import { esc, formatTime } from '../lib/html';
import { t } from '../lib/i18n';
import { activeWarnings, isStale, loadWeather } from './weatherLayer';
import { bigQuakes, loadQuakes, quakeStatus, tsunamiAlerts, tsunamiStatus } from './quakeLayer';
import { fillAirStatus } from './airLayer';
import { fillFiresStatus } from './firesPanels'; // fires layer
import { fillFloodsStatus } from './floodsLayer'; // floods layer: cyclone or alerts line

// Thin bar under the top bar, World Monitor style: what is live right now,
// plus the "Test version" note (always visible while news is SAMPLE).
// The warning count and weather time are filled in after weather.json loads.

export function statusBar(lang: Lang, sample: boolean): string {
  return `
    <div class="statusbar">
      <div class="statusbar__in">
        <span class="stat" data-stat="warn" hidden></span>
        <span class="stat stat--quake" data-stat="eq" hidden></span>
        <span class="stat stat--quake" data-stat="tsunami" hidden></span>
        <span class="stat stat--fl" data-stat="fl" hidden></span>
        <span class="stat stat--air" data-stat="aq" hidden></span>
        <span class="stat stat--quake stat--fire" data-stat="fire" hidden></span>
        <span class="stat stat--muted" data-stat="wx" hidden></span>
        ${
          sample
            ? `<span class="stat stat--test" role="note"><span class="badge-sample">${esc(t('testBadge', lang))}</span>${esc(t('testNote', lang))}</span>`
            : ''
        }
      </div>
    </div>`;
}

/** Fills in the live parts. Safe to call after every render. */
export function fillStatusBar(root: HTMLElement, lang: Lang): void {
  const warnEl = root.querySelector<HTMLElement>('[data-stat="warn"]');
  const wxEl = root.querySelector<HTMLElement>('[data-stat="wx"]');
  if (!warnEl || !wxEl) return;
  loadWeather()
    .then((d) => {
      if (!warnEl.isConnected) return;
      // Only real data is counted here; SAMPLE warnings never show as live.
      if (d.warnings && d.warningsSample === false) {
        const n = activeWarnings(d).length;
        warnEl.innerHTML = n
          ? `<button type="button" class="stat__btn" data-action="show-warnings">
               <span class="live-dot" aria-hidden="true"></span>
               <b>${n}</b> ${esc(t(n === 1 ? 'statusWarning1' : 'statusWarnings', lang))}
               <span class="stat__go">${esc(t('statusSeeMap', lang))} →</span>
             </button>`
          : `<span class="live-dot" aria-hidden="true"></span>${esc(t('statusNoWarnings', lang))}`;
        warnEl.hidden = false;
      }
      if (!d.sample) {
        wxEl.textContent = `${t('statusWeather', lang)} ${formatTime(d.generatedAt, lang)}`;
        wxEl.classList.toggle('stat--old', isStale(d));
        wxEl.hidden = false;
      }
    })
    .catch(() => {
      /* the bar simply stays without live numbers */
    });

  // Earthquakes (quakeLayer.ts): one line only for a real M5+ quake inside India in the last 24 hours.
  // Tsunami (INCOIS): one line only for a fresh bulletin that is not plain "no threat for India", in INCOIS's words.
  const eqEl = root.querySelector<HTMLElement>('[data-stat="eq"]');
  const tsuEl = root.querySelector<HTMLElement>('[data-stat="tsunami"]');
  if (eqEl) {
    loadQuakes()
      .then((d) => {
        if (!eqEl.isConnected) return;
        const alert = tsunamiAlerts(d)[0];
        if (tsuEl && alert && d.tsunami) {
          tsuEl.innerHTML = tsunamiStatus(alert, d.tsunami, lang);
          tsuEl.hidden = false;
        }
        const big = bigQuakes(d);
        if (!big.length) return;
        eqEl.innerHTML = `<button type="button" class="stat__btn" data-action="show-quakes">
            <span class="stat__eq" aria-hidden="true">⚠</span>
            ${quakeStatus(big, lang)}
            <span class="stat__go">${esc(t('statusSeeMap', lang))} →</span>
          </button>`;
        eqEl.hidden = false;
      })
      .catch(() => {
        /* no earthquakes file: no quake line */
      });
  }

  // Air quality (airLayer.ts): one line only when fresh real readings show Very Poor or Severe stations.
  fillAirStatus(root, lang);
  // Fires (firesPanels.ts): one line only for an unusually dense cluster of real fires in the last 24 hours.
  fillFiresStatus(root, lang);

  // Floods and cyclones (floodsLayer.ts): a live cyclone, else the count of flood/avalanche/landslide/coast alerts.
  fillFloodsStatus(root);
}
