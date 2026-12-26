// The dashboard list's fixtures (dashboard §5.1): rows as `listRowOf` gives them, and the options sheet's frame
// (2026-12-07 08:54), so a test reads one session per line.
import type { Back, DoorFacts, ListRow, ListView } from '../src/dashboard_view.js';

let next = 0;

/** A session id: eight hex characters a test can read, then a tail that keeps ids apart. */
export const sid = (head: string) => `${head}-0000-4000-8000-${String((next += 1)).padStart(12, '0')}`;

export const NO_DOOR: DoorFacts = { asks: { main: false, agents: 0, agent: null }, working: { titles: [], count: 0 }, newest: null, back: null, last: null };

export const back = (over: Partial<Back>): Back => ({ count: 0, known: 0, reported: 0, pending: 0, unavailable: 0, cut: false, ...over });

/** A live, settled row with nothing standing; `over` sets the rest. */
export function row(over: Partial<Omit<ListRow, 'ages'>> & { readonly ages?: Partial<ListRow['ages']> } = {}): ListRow {
  const { ages, ...rest } = over;
  return {
    id: sid('aaaaaaaa'),
    title: 'A session',
    slug: '-Users-aself-uluops',
    headless: false,
    state: 'live',
    settled: true,
    turnUnseen: false,
    stale: false,
    failed: false,
    hookFault: null,
    viewFailed: false,
    recency: 1000,
    firstLineAt: 1000,
    endedAt: null,
    promptAt: null,
    stalls: 0,
    error: false,
    counts: { running: 1, finished: 2 },
    agents: 3,
    spend: { total: 12_000, estimated: false, available: true },
    door: NO_DOOR,
    ...rest,
    ages: { row: '0m', ended: null, mainBlocked: null, agentBlocked: null, stalled: null, turn: null, prompt: null, ...ages },
  };
}

export const view = (rows: readonly ListRow[], over: Partial<ListView> = {}): ListView => ({
  rows,
  since: '1h',
  notices: [],
  clock: ['2026-12-07 08:54', '08:54'],
  cursor: null,
  headlessOpen: false,
  foldOpen: false,
  key: false,
  scroll: 0,
  ...over,
});

/** The options sheet's sessions (§5.1's frames): one asking, two your turn, one stalled, two live, three headless, two ended. */
export function sheet(): ListRow[] {
  return [
    row({
      id: sid('8c1f0a2e'),
      title: 'Dashboard spec review',
      state: 'asking',
      firstLineAt: 900,
      promptAt: 5000,
      counts: { running: 3, finished: 40 },
      spend: { total: 412_000, estimated: false, available: true },
      ages: { mainBlocked: '40s', prompt: '40s' },
      door: { ...NO_DOOR, asks: { main: true, agents: 0, agent: null }, working: { titles: ['Dieter Rams', 'chain-tracer', 'Explore'], count: 3 }, newest: 'Dieter Rams' },
    }),
    row({
      id: sid('2b77e910'),
      title: 'Fix the label floor',
      state: 'your-turn',
      firstLineAt: 800,
      counts: { running: 0, finished: 6 },
      spend: { total: 88_000, estimated: false, available: true },
      ages: { turn: '4m' },
      door: { ...NO_DOOR, back: back({ count: 3, known: 3, reported: 31 }), last: { title: 'docs-validator', findings: { state: 'known', count: 13, cut: false } } },
    }),
    row({
      id: sid('5d0c3b41'),
      title: 'C-9 lab probe',
      state: 'your-turn',
      firstLineAt: 700,
      counts: { running: 0, finished: 2 },
      spend: { total: 31_000, estimated: false, available: true },
      ages: { turn: '11m' },
      door: { ...NO_DOOR, back: back({ count: 1, unavailable: 1 }), last: { title: 'general-purpose', findings: { state: 'unavailable', count: 0, cut: false } } },
    }),
    row({ id: sid('91aa07c2'), title: 'Ecosystem calibration', state: 'stalled', stalls: 1, firstLineAt: 600, counts: { running: 1, finished: 12 }, spend: { total: 204_000, estimated: false, available: true }, ages: { row: '14m', stalled: '14m' } }),
    row({ id: sid('87725eec'), title: null, slug: '-Users-aself-uluops', firstLineAt: 500, counts: { running: 1, finished: 6 }, spend: { total: 1_500_000, estimated: false, available: true }, door: { ...NO_DOOR, working: { titles: ['Dieter Rams'], count: 1 }, newest: 'Dieter Rams' } }),
    row({ id: sid('e4d29b10'), title: null, slug: '-Users-aself-uluops-specifications', firstLineAt: 400, counts: { running: 2, finished: 9 }, spend: { total: 57_000, estimated: true, available: true }, door: { ...NO_DOOR, working: { titles: ['Explore', 'Plan'], count: 2 }, newest: 'Explore' } }),
    ...[1, 2, 3].map((n) => row({ id: sid(`d${n}d${n}d${n}d${n}`), headless: true, state: 'open', firstLineAt: 300 - n, counts: { running: 0, finished: n === 1 ? 17 : 0 }, spend: { total: n === 1 ? 96_000 : 0, estimated: true, available: true }, ages: { row: '31m' } })),
    ...[1, 2].map((n) => row({ id: sid(`e${n}e${n}e${n}e${n}`), state: 'ended', endedAt: 100 * n, firstLineAt: 200 - n, counts: { running: 0, finished: 11 }, spend: { total: 100_500, estimated: false, available: true }, ages: { row: '48m', ended: n === 2 ? '48m' : '1h' } })),
  ];
}
