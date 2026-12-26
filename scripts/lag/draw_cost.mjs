// Scroll lag, measured from inside (README, Develop, "When scrolling lags"): builds the dashboard over this machine's
// live sessions as `cli.ts` does, enters a row, opens a pane, and times the dashboard's step, the entered view's
// draw, and a scroll step with its draw. CPU only: what reaches the terminal is `scroll_burst.py`'s.
//
//   node scripts/lag/draw_cost.mjs <package dir> [cols] [rows] [row index]
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const D = process.argv[2];
const numbers = process.argv.slice(3);
if (D === undefined || numbers.length > 3 || !numbers.every((n) => /^\d+$/.test(n))) {
  console.error('usage: node scripts/lag/draw_cost.mjs <package dir> [cols] [rows] [row index]');
  process.exit(2);
}
const imp = (m) => import(pathToFileURL(resolve(D, 'dist', `${m}.js`)).href);
const [{ Dashboard }, { Discovery }, { Pipeline }, spool, { resolveRoots, parseSince }, { dashboardCall, dashboardSetup }, { watchHooks }, versions] = await Promise.all(
  ['dashboard', 'dashboard_rows', 'pipeline', 'spool', 'sessions', 'command', 'install', 'versions'].map(imp));
const panes = spool.panesRoot(homedir());
const call = dashboardCall([], true, parseSince);
const view = new Dashboard({
  depth: 'truecolor', hooks: watchHooks(process.env, homedir()),
  versions: new versions.SpawnVersions(versions.spawnsPath(homedir()), versions.agentsRoot(homedir())),
  clock: () => Date.now(),
  ...dashboardSetup(call, { discovery: new Discovery(resolveRoots(process.env, homedir()).projects, panes), pipeline: (b, s) => new Pipeline(b, s), sweep: () => {} }),
});
const VP = { cols: Number(process.argv[3] ?? 200), rows: Number(process.argv[4] ?? 60) };
const t = (f) => { const a = performance.now(); f(); return performance.now() - a; };
const stats = (xs) => { const s = [...xs].sort((a, b) => a - b); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1); return `n=${s.length} p50=${q(0.5)} p90=${q(0.9)} max=${q(1)} ms`; };
// Catch the list up.
for (let n = 0; n < 400; n++) { const r = view.step(); if (!r.more && n > 20) break; }
view.draw(VP, Date.now());
const listSteps = []; for (let n = 0; n < 40; n++) listSteps.push(t(() => view.step()));
console.log('list: step', stats(listSteps), '| rows', view.rows.rows(Date.now()).length);
// Enter the row with the most agents finished (long reports), open its first pane.
const rows = view.rows.rows(Date.now());
const pick = Number(process.argv[5] ?? 0);
for (let n = 0; n < pick; n++) view.press('down');
view.draw(VP, Date.now());
view.press('open');
for (let n = 0; n < 400; n++) { const r = view.step(); if (!r.more && n > 5) break; }
view.draw(VP, Date.now()); view.press('open'); view.draw(VP, Date.now());
const inside = view.entered;
console.log('entered', inside?.row.found.id.slice(0, 8), 'agents', inside?.view.pipeline?.facts?.instances.size, 'selected', JSON.stringify(inside?.view.selection));
const steps = [], draws = [], scrolls = [];
for (let n = 0; n < 40; n++) { steps.push(t(() => view.step())); draws.push(t(() => view.draw(VP, Date.now()))); }
for (let n = 0; n < 60; n++) scrolls.push(t(() => { view.press(n % 30 < 15 ? 'down' : 'up'); view.draw(VP, Date.now()); }));
console.log('entered: step', stats(steps));
console.log('entered: draw', stats(draws));
console.log('entered: scroll+draw', stats(scrolls));
process.exit(0);
