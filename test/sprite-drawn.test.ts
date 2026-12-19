// U20a-2: sprites drawn (spec §8.7, D139, D192, D328) and the open pane's look rule (D293). The renderer is
// `sprite.test.ts`'s; this holds what the painter does with it: which body, which emblem, which characters, which
// colours, at every depth, in both front ends' one frame.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type HeaderNode, type Layout, type LookNode } from '../src/apply_layout.js';
import { ARCHETYPES } from '../src/archetypes.js';
import { composeCanvas, type PaintedPane } from '../src/compose.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { CARD_FLOOR, COLUMN_AT, H_FLOOR, ICON_BESIDE, ICON_COLUMN_AT, lookRule, spriteLines, standardHead } from '../src/open_pane.js';
import { lookOf } from '../src/frame.js';
import { paintPane } from '../src/paint.js';
import type { PaneView } from '../src/project.js';
import { binding, type Candidate, type Theme } from '../src/resolve.js';
import { BODIES, SHIPPED_THEMES } from '../src/shipped.js';
import { iconSprite, sprite } from '../src/sprite.js';
import { contrast, DEPTHS, FLOOR, hexAt, TERMINAL } from '@uluops/agent-pane-theme/colour';
import { GREY, paletteOf, render, SPRITE_ALERT, SPRITE_INK, spriteCell, styleOf, type Halves, type PanePaint, type SpriteMark } from '../src/style.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T;
const layout = json<Layout>('test/fixtures/default.layout.json');
const sample = json<PaneView>('test/fixtures/sample.view.json');
const socrates = SHIPPED_THEMES.find((t) => t.agent?.profile === 'socrates') as Theme;

const headerOf = (type: string | null, theme: Theme = socrates, mood?: string, second = 0): HeaderNode => {
  const { agent_type: _type, ...rest } = sample.identity as Record<string, unknown>;
  const identity = { ...rest, ...(type === null ? {} : { agent_type: type }) };
  const view = { ...sample, identity, status: { ...sample.status, ...(mood === undefined ? {} : { mood }) } } as PaneView;
  return applyLayout(layout, view, theme, { tier: 'focus', second }).regions[0] as HeaderNode;
};
const text = (h: HeaderNode) => spriteLines(h).map((l) => l.text);

test('D328: the body is the agent\'s archetype\'s, so two types differ under one theme (D139 met)', () => {
  const seen = new Set([...BODIES.keys()].map((type) => text(headerOf(type)).join('\n')));
  assert.equal(seen.size, BODIES.size, 'every archetype draws its own body');
  // No type, or one the package ships no body for, draws `default`'s.
  assert.deepEqual(text(headerOf(null)), text(headerOf('default')));
  assert.deepEqual(text(headerOf('composer')), text(headerOf('default')));
});

test('D328: the emblem is the bound theme\'s, so one type under two themes differs, and an archetype has none', () => {
  const rams = SHIPPED_THEMES.find((t) => t.agent?.profile === 'dieter-rams') as Theme;
  assert.notDeepEqual(text(headerOf('analyst', socrates)), text(headerOf('analyst', rams)));
  const bare = ARCHETYPES.get('analyst') as Theme;
  // The archetype's sprite is the body alone: the renderer's, with no emblem, cell for cell.
  assert.deepEqual(text(headerOf('analyst', bare)), sprite(BODIES.get('analyst') as string[], null, 'working').rows);
});

test('a cell\'s character follows its halves, and each set cell carries its halves as a mark', () => {
  for (const type of BODIES.keys()) {
    const header = headerOf(type);
    const drawn = sprite(BODIES.get(type) as string[], header.emblem, header.sprite.mood, header.sprite.second);
    spriteLines(header).forEach((line, y) => {
      Array.from(line.text).forEach((char, x) => {
        const { top, bottom } = drawn.cells[y]?.[x] as { top: Halves['top']; bottom: Halves['bottom'] };
        const want = top === null ? (bottom === null ? ' ' : '▄') : bottom === null || bottom !== top ? '▀' : '█';
        assert.equal(char, want, `${type} ${x},${y}`);
        const span = line.spans.find((s) => s.at === x);
        if (top === null && bottom === null) assert.equal(span, undefined);
        else assert.deepEqual(span?.mark, { halves: { top, bottom } });
      });
    });
  }
  // A cell whose halves take two roles draws `▀`, the lower role its background. The cast keeps its emblems off the
  // body (studio A18), so a two-role emblem makes one: its rows 1 and 2 share the sprite's cell row 2.
  const twoRoles = { ...socrates, sprite: { glyph: 's', legend: { '.': 'transparent', a: 'accent', m: 'muted' }, emblem: ['......', 'aaaaaa', 'mmmmmm', '......', '......', '......'] } } as Theme;
  const row = spriteLines(headerOf('default', twoRoles))[2];
  assert.ok(row !== undefined);
  assert.equal(row.text.slice(3, 9), '▀▀▀▀▀▀');
  assert.deepEqual(row.spans.filter((s) => s.at >= 3 && s.at < 9).map((s) => s.mark), Array.from({ length: 6 }, () => ({ halves: { top: 'accent', bottom: 'muted' } })));
});

test('§8.7: the body takes its mood\'s role, and waiting alternates with the frame\'s second', () => {
  const role = (h: HeaderNode) => new Set(spriteLines(h).flatMap((l) => l.spans.map((s) => ('halves' in s.mark ? s.mark.halves.top ?? s.mark.halves.bottom : null))));
  const bare = ARCHETYPES.get('validator') as Theme;
  assert.deepEqual(role(headerOf('validator', bare, 'error')), new Set(['alert']));
  assert.deepEqual(role(headerOf('validator', bare, 'done')), new Set(['muted']));
  assert.deepEqual(role(headerOf('validator', bare, 'waiting', 10)), new Set(['ink']));
  assert.deepEqual(role(headerOf('validator', bare, 'waiting', 11)), new Set(['muted']));
});

const paletteOfTheme = paletteOf(socrates as unknown as Record<string, unknown>);
const mark = (top: Halves['top'], bottom: Halves['bottom'], paint: PanePaint): SpriteMark => ({ halves: { top, bottom }, paint });

test('a grounded pane draws a sprite cell from its palette, on its ground, the lower role behind a split cell', () => {
  assert.ok(paletteOfTheme !== null);
  const paint = { palette: paletteOfTheme, grounded: true };
  for (const depth of DEPTHS) {
    assert.deepEqual(styleOf(mark('ink', null, paint), depth), { fg: paletteOfTheme.ink, bg: paletteOfTheme.ground });
    assert.deepEqual(styleOf(mark(null, 'accent', paint), depth), { fg: paletteOfTheme.accent, bg: paletteOfTheme.ground });
    assert.deepEqual(styleOf(mark('accent', 'ink', paint), depth), { fg: paletteOfTheme.accent, bg: paletteOfTheme.ink });
    assert.deepEqual(styleOf(mark('alert', 'alert', paint), depth), { fg: paletteOfTheme.alert, bg: paletteOfTheme.ground });
    // D264: muted is ink at 16 colours on a ground.
    assert.deepEqual(styleOf(mark('muted', null, paint), depth).fg, depth === 'ansi16' ? paletteOfTheme.ink : paletteOfTheme.muted);
  }
});

test('on the terminal\'s background a sprite cell takes fixed colours, a dropped accent draws as ink, muted is ink at 16 (D329), and nothing has a ground', () => {
  assert.ok(paletteOfTheme !== null);
  const dropped = { ...paletteOfTheme, kept: { truecolor: false, ansi256: true, ansi16: false } };
  for (const paint of [{ palette: null, grounded: false }, { palette: dropped, grounded: false }]) {
    for (const depth of DEPTHS) {
      const muted = depth === 'ansi16' ? SPRITE_INK : GREY;
      assert.deepEqual(styleOf(mark('ink', null, paint), depth), { fg: SPRITE_INK });
      assert.deepEqual(styleOf(mark('muted', null, paint), depth), { fg: muted });
      assert.deepEqual(styleOf(mark('alert', null, paint), depth), { fg: SPRITE_ALERT });
      const accent = paint.palette !== null && paint.palette.kept[depth] ? paint.palette.accent : SPRITE_INK;
      assert.deepEqual(styleOf(mark('accent', 'alert', paint), depth), { fg: accent, bg: SPRITE_ALERT });
    }
  }
  assert.deepEqual(styleOf(mark('ink', 'muted', { palette: null, grounded: false }), 'none'), {});
});

test('D330: where an emblem half and a body half take one colour, the emblem\'s half alone draws; otherwise both do', () => {
  const paint = { palette: null, grounded: false };
  const cell = (top: Halves['top'], bottom: Halves['bottom'], emblem: Halves['emblem'], depth: (typeof DEPTHS)[number]) =>
    spriteCell({ halves: { top, bottom, ...(emblem === undefined ? {} : { emblem }) }, paint }, depth);
  // A dropped accent (no palette) is ink, the working body's colour: the body's half goes.
  assert.deepEqual(cell('accent', 'ink', 'top', 'truecolor'), { char: '▀', style: { fg: SPRITE_INK } });
  assert.deepEqual(cell('ink', 'accent', 'bottom', 'truecolor'), { char: '▄', style: { fg: SPRITE_INK } });
  // Without the emblem's side named, one colour is one block, as before.
  assert.deepEqual(cell('accent', 'ink', undefined, 'truecolor'), { char: '█', style: { fg: SPRITE_INK } });
  // At 16 colours muted is ink (D329), so an emblem's muted over a working body splits apart too.
  assert.equal(cell('muted', 'ink', 'top', 'ansi16').char, '▀');
  assert.deepEqual(cell('muted', 'ink', 'top', 'truecolor'), { char: '▀', style: { fg: GREY, bg: SPRITE_INK } });
});

test('D330: across the shipped cast, no emblem half fuses with a body half at any depth or mood', () => {
  let named = 0;
  let wouldFuse = 0;
  for (const theme of SHIPPED_THEMES) {
    for (const type of BODIES.keys()) {
      for (const [mood, second] of [['working', 0], ['waiting', 1], ['done', 0], ['error', 0]] as const) {
        const header = headerOf(type, theme, mood, second);
        const palette = paletteOf(theme as unknown as Record<string, unknown>);
        for (const grounded of [false, true]) {
          const paint = { palette, grounded };
          for (const line of spriteLines(header)) {
            for (const span of line.spans) {
              if (!('halves' in span.mark) || span.mark.halves.emblem === undefined) continue;
              named += 1;
              for (const depth of DEPTHS) {
                const drawn = spriteCell({ halves: span.mark.halves, paint }, depth);
                // Control: the same cell with the emblem's side unnamed.
                const { emblem: _side, ...plain } = span.mark.halves;
                if (spriteCell({ halves: plain, paint }, depth).char === '█') wouldFuse += 1;
                assert.notEqual(drawn.char, '█', `${theme.theme_id} ${type} ${mood} ${depth}`);
                if (drawn.char === '▀' && drawn.style.bg !== undefined && drawn.style.bg !== palette?.ground) assert.notEqual(drawn.style.fg, drawn.style.bg);
              }
            }
          }
        }
      }
    }
  }
  assert.ok(named > 0, 'some cells pair an emblem half with a body half');
  assert.ok(wouldFuse > 0, 'without the rule some would fuse, so this test can fail');
});

test('the sprite\'s fixed colours hold their floors on the terminal at every depth', () => {
  for (const depth of DEPTHS) {
    assert.ok(contrast(hexAt(SPRITE_INK, depth), TERMINAL) >= FLOOR.ink, `ink ${depth}`);
    assert.ok(contrast(hexAt(SPRITE_ALERT, depth), TERMINAL) >= FLOOR.alert, `alert ${depth}`);
  }
  // Control: xterm's plain red at 16 is under the floor, which is why the alert is bright red there.
  assert.ok(contrast(hexAt({ ...SPRITE_ALERT, ansi16: 'red' }, 'ansi16'), TERMINAL) < FLOOR.alert);
});

test('with no colour a split cell draws whole, so the shape survives NO_COLOR; others draw as written', () => {
  const paint = { palette: null, grounded: false };
  const marks = [mark('accent', 'alert', paint), mark('ink', null, paint), null];
  assert.equal(render(['▀', '▀', 'x'], marks, 'none'), '█▀x');
  assert.equal(render(['▀', '▀', 'x'], marks, 'truecolor').replace(/\u001b\[[0-9;]*m/g, ''), '▀▀x', 'at a depth the character is the halves\' colours\'');
  // A dropped accent over ink is one colour, so one block (halfBlock on colours, D330).
  assert.equal(render(['▀'], [mark('accent', 'ink', paint)], 'truecolor').replace(/\u001b\[[0-9;]*m/g, ''), '█');
});

const look = (theme_id: string, rung: LookNode['rung'], source: LookNode['source']): LookNode => ({ theme_id, rung, source });

test('D293: the look rule names the theme, its rung and its source, muted, and gives way source first, never cutting the id', () => {
  const rule = lookRule(look('socrates', 'profile', 'shipped'), 80);
  assert.equal(rule.text, '— LOOK — socrates · by profile · shipped —');
  assert.deepEqual(rule.spans, [{ at: 0, cells: rule.text.length, mark: { role: 'muted' } }]);
  assert.equal(lookRule(look('scout', 'name', 'user'), 80).text, '— LOOK — scout · by name · your file —');
  assert.equal(lookRule(look('archetype/analyst', 'archetype', 'shipped'), 80).text, '— LOOK — archetype/analyst · by archetype · shipped —');
  assert.equal(lookRule(look('archetype/default', null, null), 80).text, '— LOOK — default · no theme matched —');
  const full = '— LOOK — socrates · by profile · shipped —'.length;
  assert.equal(lookRule(look('socrates', 'profile', 'shipped'), full - 1).text, '— LOOK — socrates · by profile —');
  assert.equal(lookRule(look('socrates', 'profile', 'shipped'), 20).text, '— LOOK — socrates —');
  assert.equal(lookRule(look('socrates', 'profile', 'shipped'), 12).text, '— socrates —');
  assert.equal(lookRule(look('socrates', 'profile', 'shipped'), 5).text, 'socrates', 'the id whole, past the width: never another theme\'s name');
});

test('D293: binding says the rung and the source; a typed archetype is shipped, and default is no match', () => {
  const shipped: Candidate[] = SHIPPED_THEMES.map((theme) => ({ source: 'shipped', theme }));
  const mine: Candidate = { source: 'user', theme: { theme_id: 'mine', agent: { name: 'scout' } } };
  const of = (identity: object, c: Candidate[] = shipped) => {
    const { rung, source, theme } = binding(identity, c, ARCHETYPES);
    return [theme.theme_id, rung, source];
  };
  assert.deepEqual(of({ name: 'socrates-analyst', profile: 'socrates', agent_type: 'analyst' }), [socrates.theme_id, 'profile', 'shipped']);
  assert.deepEqual(of({ name: 'scout' }, [...shipped, mine]), ['mine', 'name', 'user']);
  assert.deepEqual(of({ name: 'issue-batcher', agent_type: 'executor' }), ['archetype/executor', 'archetype', 'shipped']);
  assert.deepEqual(of({ name: 'stranger' }), ['archetype/default', null, null]);
  assert.deepEqual(of({ name: 'stranger', agent_type: 'default' }), ['archetype/default', null, null], 'default is the fall-back, not a match');
});

test('compose keeps a sprite cell\'s halves and gives it the pane\'s paint, one mark per pair', () => {
  assert.ok(paletteOfTheme !== null);
  const paint: PanePaint = { palette: paletteOfTheme, grounded: true };
  const halves = (top: Halves['top'], bottom: Halves['bottom']) => ({ halves: { top, bottom } });
  const pane: PaintedPane = {
    id: 'a', tier: 'card', x: 0, y: 0, w: 8, h: 3, lines: ['▀▀█'], paint,
    spans: [[{ at: 0, cells: 1, mark: halves('accent', 'muted') }, { at: 1, cells: 1, mark: halves('accent', 'muted') }, { at: 2, cells: 1, mark: halves('ink', 'ink') }]],
  };
  const row = composeCanvas([pane], '', { cols: 8, rows: 4 }).marks[2] ?? [];
  const [first, second, third] = [row[1], row[2], row[3]];
  assert.deepEqual(first, { halves: { top: 'accent', bottom: 'muted' }, paint });
  assert.equal(first, second, 'one mark for one pair of halves');
  assert.deepEqual(third, { halves: { top: 'ink', bottom: 'ink' }, paint });
});

test('standard draws the sprite beside its text header from the card\'s floor, and below it the text header with the glyph', () => {
  const header = applyLayout(layout, sample, socrates, { tier: 'standard' }).regions[0] as HeaderNode;
  const art = spriteLines(header).map((l) => l.text);
  for (const width of [CARD_FLOOR, 60, 120]) {
    const lines = standardHead(header, width).map((l) => l.text);
    assert.deepEqual(lines.slice(0, 6).map((l) => l.slice(0, 12)), art, `${width}: the sprite in its space`);
    assert.ok(lines[0]?.slice(COLUMN_AT).startsWith('Soc') && lines[0]?.endsWith('● QUESTIONING'), `${width}: the title beside it, no glyph, the state whole: ${lines[0]}`);
    assert.ok(lines.every((l) => cells(l) <= width), `${width}`);
  }
  const under = standardHead(header, CARD_FLOOR - 1).map((l) => l.text);
  assert.ok(under[0]?.startsWith(`${socrates.sprite?.glyph} Socrates`), `below the floor: ${under[0]}`);
  assert.ok(!under.some((l) => /[▀▄█]/.test(l)), 'and no sprite');
});

// ── U20b: a theme's icon (§8.7 `icon`; D331-D333) ──

/** A 24×24 over the canonical legend with blocks of every role, so its 12×12 and 24×24 both differ from any body. */
const ICON = Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, (__, x) => (y < 2 || x < 2 ? '.' : ['a', 'i', 'm', '.'][((x >> 2) + (y >> 2)) % 4] as string)).join(''));
const iconed = { ...socrates, sprite: { ...socrates.sprite, icon: ICON } } as Theme;
const iconOf = { rows: ICON, legend: { '.': 'transparent', a: 'accent', i: 'ink', m: 'muted' } };
const tree = (theme: Theme, tier: string) => applyLayout(layout, sample, theme, { tier, ordinal: 2 });
const painted = (theme: Theme, tier: string, width: number, open = false) =>
  paintPane(tree(theme, tier), { width, rows: 40, ...(open ? { open: true } : {}) }, lookOf(theme)).lines.map((l) => l.text);

test('D331: a theme with an icon draws its 12×12 where the archetype stood, whatever the type and mood; one without draws its archetype', () => {
  const small = iconSprite(iconOf).rows;
  for (const type of [...BODIES.keys(), null]) {
    for (const mood of ['working', 'done', 'error', 'waiting']) {
      for (const second of [0, 1]) assert.deepEqual(text(headerOf(type, iconed, mood, second)), small, `${type} ${mood} ${second}`);
    }
  }
  assert.notDeepEqual(text(headerOf('analyst', socrates)), small);
  assert.deepEqual(text(headerOf('analyst', socrates)), sprite(BODIES.get('analyst') as string[], headerOf('analyst').emblem, 'working').rows, 'no icon: body and emblem');
  // A malformed icon is none, and never throws: the archetype draws (run #52). The validator refuses all of these
  // at load; a theme built by hand reaches applyLayout without it.
  for (const icon of ['x', [5], [['a']], { 0: 'a' }, null]) {
    const odd = { ...socrates, sprite: { ...socrates.sprite, icon } } as Theme;
    assert.deepEqual(text(headerOf('analyst', odd)), text(headerOf('analyst', socrates)), JSON.stringify(icon));
  }
  for (const sprite of [{ ...socrates.sprite, icon: ICON, legend: undefined }, { ...socrates.sprite, icon: ICON, legend: ['a'] }, { ...socrates.sprite, icon: ICON, legend: null }]) {
    const odd = { ...socrates, sprite } as Theme;
    const { icon: _icon, ...without } = sprite;
    assert.deepEqual(text(headerOf('analyst', odd)), text(headerOf('analyst', { ...socrates, sprite: without } as Theme)), 'no legend: no icon');
  }
  // A row far past 24 draws as its first 24 (the cost bounded, run #52).
  const long = { ...socrates, sprite: { ...socrates.sprite, icon: ICON.map((row) => row + 'a'.repeat(100_000)) } } as Theme;
  assert.deepEqual(text(headerOf('analyst', long)), small);
  // An empty icon is none, so the archetype draws rather than a blank space.
  const blank = { ...socrates, sprite: { ...socrates.sprite, icon: [] } } as Theme;
  assert.deepEqual(text(headerOf('analyst', blank)), text(headerOf('analyst', socrates)));
});

test('D331: an icon cell carries its halves and no emblem side: two halves of one colour are the art (D330 is the archetype\'s)', () => {
  const { cells: drawn } = iconSprite(iconOf);
  spriteLines(headerOf('analyst', iconed)).forEach((line, y) => {
    Array.from(line.text).forEach((_, x) => {
      const { top, bottom } = drawn[y]?.[x] as { top: Halves['top']; bottom: Halves['bottom'] };
      const span = line.spans.find((s) => s.at === x);
      if (top === null && bottom === null) assert.equal(span, undefined);
      else assert.deepEqual(span?.mark, { halves: { top, bottom } }, `${x},${y}`);
    });
  });
});

test('D331: card, standard and a grid focus draw the icon at 12×12 with no layout change', () => {
  const small = iconSprite(iconOf).rows;
  for (const [tier, width] of [['card', 34], ['standard', 60], ['focus', 120]] as const) {
    const lines = painted(iconed, tier, width);
    assert.deepEqual(lines.slice(0, 6).map((l) => l.slice(0, 12)), small, `${tier}: the icon in the sprite's space`);
    assert.deepEqual(lines.slice(0, 6).map((l) => l.slice(12, COLUMN_AT)), painted(socrates, tier, width).slice(0, 6).map((l) => l.slice(12, COLUMN_AT)), `${tier}: the gap as the archetype's`);
    assert.deepEqual(lines.map((l) => l.slice(COLUMN_AT)), painted(socrates, tier, width).map((l) => l.slice(COLUMN_AT)), `${tier}: the column unchanged`);
  }
});

test('D331: the open pane draws the 24×24 from ICON_BESIDE, the column beside it at H_FLOOR, and the 12×12 under it', () => {
  assert.equal(ICON_BESIDE, 24 + 2 + H_FLOOR, 'derived from the open head (amended 2026-12-16)');
  assert.equal(ICON_BESIDE, 64, 'the width D331 states: a change to H_FLOOR moves it, and must say so');
  const big = iconSprite(iconOf, 24).rows;
  for (const width of [ICON_BESIDE, 100, 160]) {
    const lines = painted(iconed, 'focus', width, true);
    assert.deepEqual(lines.slice(0, 12).map((l) => l.slice(0, 24).padEnd(24)), big, `${width}: the icon as authored`);
    assert.ok(lines[0]?.slice(ICON_COLUMN_AT).startsWith('Soc'), `${width}: the title at ${ICON_COLUMN_AT}: ${lines[0]}`);
    assert.ok(lines[0]?.endsWith('● QUESTIONING'), `${width}: the state cell whole, at the right: ${lines[0]}`);
    assert.ok(lines.every((l) => cells(l) <= width), `${width}: nothing past the width`);
  }
  const under = painted(iconed, 'focus', ICON_BESIDE - 1, true);
  assert.deepEqual(under.slice(0, 6).map((l) => l.slice(0, 12)), iconSprite(iconOf).rows, 'one under: the 12×12');
  assert.ok(under[0]?.slice(COLUMN_AT).startsWith('Soc'));
  // A grid focus as wide never draws the 24×24, so panes don't swap sizes as the grid resizes.
  assert.deepEqual(painted(iconed, 'focus', 160).slice(0, 6).map((l) => l.slice(0, 12)), iconSprite(iconOf).rows);
  // No icon: the archetype at any width, open or not.
  assert.deepEqual(painted(socrates, 'focus', 160, true).slice(0, 6).map((l) => l.slice(0, 12)), text(tree(socrates, 'focus').regions[0] as HeaderNode));
});
