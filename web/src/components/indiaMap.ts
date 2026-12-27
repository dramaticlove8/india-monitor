import type { Lang, Story } from '../data/types';
import { STATES } from '../data/states';
import { esc } from '../lib/html';
import { pick, t } from '../lib/i18n';

// A simple tile map: one box per state, placed roughly where it is.
// It avoids drawing borders. A real outline map must use official
// Survey of India boundaries (see docs/roadmap.md).

const COLS = 8;
const ROWS = 7;

export function countByState(stories: Story[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of stories) counts.set(s.state, (counts.get(s.state) ?? 0) + 1);
  return counts;
}

/** 0 = no stories, 1–4 = darker shade for more stories. */
function level(count: number, max: number): number {
  if (count === 0 || max === 0) return 0;
  return Math.max(1, Math.ceil((count / max) * 4));
}

export function indiaMap(stories: Story[], lang: Lang): string {
  const counts = countByState(stories);
  const max = Math.max(0, ...STATES.map((s) => counts.get(s.code) ?? 0));

  const tiles = STATES.map((s) => {
    const n = counts.get(s.code) ?? 0;
    const name = pick(s.name, lang);
    return `
      <a class="tile tile--l${level(n, max)}" href="#/state/${esc(s.code)}"
         style="grid-column:${s.col + 1};grid-row:${s.row + 1}"
         aria-label="${esc(name)}: ${n} ${esc(t(n === 1 ? 'storyCountOne' : 'storiesCount', lang))}" title="${esc(name)} · ${n}">
        <span class="tile__code">${esc(s.code)}</span>
        ${n > 0 ? `<span class="tile__count">${n}</span>` : ''}
      </a>`;
  }).join('');

  return `
    <section class="card map-card" aria-labelledby="map-title">
      <h2 id="map-title">${esc(t('mapTitle', lang))}</h2>
      <p class="muted">${esc(t('mapHint', lang))}</p>
      <div class="tilemap" style="--cols:${COLS};--rows:${ROWS}">${tiles}</div>
      <div class="legend" aria-hidden="true">
        <span>${esc(t('legendFew', lang))}</span>
        <i class="tile--l0"></i><i class="tile--l1"></i><i class="tile--l2"></i><i class="tile--l3"></i><i class="tile--l4"></i>
        <span>${esc(t('legendMany', lang))}</span>
      </div>
      <p class="fine">${esc(t('mapNote', lang))}</p>
    </section>`;
}
