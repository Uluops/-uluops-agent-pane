#!/usr/bin/env node
// Copies the core the in-session pane needs into the plugin (main spec §11.1, R3-1; D313).
//
// Why a copy: a Claude Code hooks module imports only its own plugin's files, so the plugin cannot
// import this package from npm. It carries the compiled modules instead, built from the same `src/`
// as the terminal dashboard, so the two front ends run one core.
//
// What is copied is derived, never typed: the value-import closure of the entries `register.tsx` imports,
// `frame.js`, `adapter_a.js` (R3-2), `catch_up.js` (R3-3), `pane_r3.js` and `press.js` (R3-4), the modules that run, and the declarations of those modules and every type they name (what `register.tsx` is type-checked against).
// `import type` vanishes at compile time, so walking the compiled `.js` counts only what loads.
//
// D337: the one dependency, `@uluops/agent-pane-theme`, is copied too, into a subfolder of the core,
// `agent-pane-theme/`, since a hooks module can't install it. Its value and declaration closures are taken by
// the same walk from what the pane's modules import of it, resolved through its `exports` to its compiled files
// under the pane's own `node_modules` (never `--dist`'s: a test's copy of the build has none), and every
// specifier for it in the copied pane files is rewritten to the relative path. A subfolder, not the flat core:
// the pane keeps a `cells.js` and the package has a `width.js`, and file names across two packages must not
// become a contract.
//
// The copy is refused, and nothing is written, when the closure would not run in a hooks module:
//   - an import that is not a relative file of the closure (`node:fs`, any bare package name but the theme's,
//     a path that leaves its own folder, or a theme subpath the package does not export);
//   - a dynamic `import()` (a module holding one does not load at all);
//   - a reference to a global the hooks runtime does not have (`Buffer`, `process`, `setTimeout`,
//     `console`, `require`), found by type-checking the closure's `.js` against ECMAScript plus the
//     engine's own declarations as pinned in `engine-types/` (R3-6; their `declare global` block is
//     the runtime's globals, so nothing here restates them) and keeping only the diagnostics
//     that say a name is undeclared. Limit: a global read as a property of `globalThis`
//     (`globalThis.process`) is not a name, and the JS checker lets it pass; tested, not caught.
//
// Usage: node scripts/build-plugin.mjs [--dist <dir>] [--out <dir>] [--theme <dir>]
//   defaults: dist, plugin/hooks/core, and the pane's node_modules/@uluops/agent-pane-theme
// Exit 0 with one summary line, or 1 naming every refusal. `npm run build:plugin` builds first.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { writePluginVersion } from './plugin-version.mjs';
import { readJson } from './read-json.mjs';

const ENTRIES = ['frame', 'adapter_a', 'catch_up', 'pane_r3', 'press'];
const HERE = dirname(fileURLToPath(import.meta.url));
/** D337: the one bare specifier the core may hold, and the subfolder of the core its files are copied to. */
const THEME = '@uluops/agent-pane-theme';
const SUB = 'agent-pane-theme';
// The pinned engine declarations, every `.d.ts` under `engine-types/` (one file, whichever place it
// was pinned from: see `scripts/engine-types.mjs`).
const PIN = join(HERE, '..', 'engine-types');
const GLOBALS = readdirSync(PIN, { recursive: true }).filter((f) => String(f).endsWith('.d.ts')).map((f) => join(PIN, String(f))).sort();
// Matched on the message, not a code list: the checker says "Cannot find name" under at least eleven
// codes (2304, 2552, 2580-2585, 2591-2593), and a list missed `console`'s 2584 on the first run.
const UNDECLARED = /^Cannot find name '/;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  const value = process.argv[i + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error(`build-plugin: ${name} takes a value`);
    process.exit(2);
  }
  return value;
}

/** Every module specifier a file names, static or dynamic, with whether it was a dynamic `import()`. */
function specifiersOf(path) {
  const text = readFileSync(path, 'utf8');
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true);
  const found = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push({ spec: node.moduleSpecifier.text, dynamic: false });
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      found.push({ spec: node.argument.literal.text, dynamic: false });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const first = node.arguments[0];
      found.push({ spec: first && ts.isStringLiteral(first) ? first.text : '<computed>', dynamic: true });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * The closure of `starts` under relative imports, mapped to `suffix` files, across the pane's build (`dist`, names
 * as they are) and the theme package (`theme.dist`, names under `agent-pane-theme/`); refusals for everything else.
 * A pane file reaches the package only by its specifier, which `theme.exports` maps to a file; inside the package,
 * only by `./` imports, which stay in the subfolder.
 */
function closureOf(dist, theme, starts, suffix, refusals) {
  const seen = new Set();
  const stack = [...starts];
  while (stack.length > 0) {
    const name = stack.pop();
    if (seen.has(name)) continue;
    const inTheme = name.startsWith(`${SUB}/`);
    const path = inTheme ? join(theme.dist, name.slice(SUB.length + 1)) : join(dist, name);
    if (!existsSync(path)) {
      refusals.push(`${name}: not found in ${inTheme ? theme.dist : dist}`);
      continue;
    }
    seen.add(name);
    for (const { spec, dynamic } of specifiersOf(path)) {
      if (dynamic) refusals.push(`${name}: dynamic import(${spec}) (a hooks module holding import() does not load)`);
      else if (!inTheme && (spec === THEME || spec.startsWith(`${THEME}/`))) {
        const file = theme.exports.get(spec);
        if (file === undefined) refusals.push(`${name}: imports '${spec}', which ${THEME} does not export`);
        else stack.push(`${SUB}/${file.replace(/\.js$/, suffix)}`);
      } else if (!spec.startsWith('./') || spec.includes('/', 2)) refusals.push(`${name}: imports '${spec}' (a hooks module imports only its own plugin's files)`);
      else stack.push(`${inTheme ? `${SUB}/` : ''}${spec.slice(2).replace(/\.js$/, suffix)}`);
    }
  }
  return [...seen].sort();
}

/** The theme package's compiled folder and its exported specifiers, each to a flat `dist` file name. */
function themeOf(dir, refusals) {
  const manifest = join(dir, 'package.json');
  if (!existsSync(manifest)) {
    refusals.push(`${THEME}: not installed at ${dir} (npm install)`);
    return { dist: join(dir, 'dist'), exports: new Map() };
  }
  const exports = new Map();
  for (const [key, value] of Object.entries(readJson(manifest).exports ?? {})) {
    const target = typeof value === 'string' ? value : value?.default;
    // Only the compiled modules: `./schemas/*` and `./package.json` are not code, and nothing in the core loads them.
    const flat = typeof target === 'string' ? /^\.\/dist\/([^/]+\.js)$/.exec(target) : null;
    if (flat !== null) exports.set(key === '.' ? THEME : `${THEME}/${key.slice(2)}`, flat[1]);
  }
  return { dist: join(dir, 'dist'), exports };
}

/** A copied pane file's theme specifiers, rewritten to the subfolder: every static form the walk reads. */
function rewritten(path, theme) {
  const text = readFileSync(path, 'utf8');
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true);
  const edits = [];
  const visit = (node) => {
    let literal;
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) literal = node.moduleSpecifier;
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) literal = node.argument.literal;
    const file = literal === undefined ? undefined : theme.exports.get(literal.text);
    if (file !== undefined) edits.push({ start: literal.getStart(source) + 1, end: literal.getEnd() - 1, text: `./${SUB}/${file}` });
    ts.forEachChild(node, visit);
  };
  visit(source);
  let out = text;
  for (const { start, end, text: replacement } of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, start) + replacement + out.slice(end);
  return out;
}

/** Names the closure's `.js` uses that neither ECMAScript nor the hooks runtime declares. */
function undeclaredIn(dist, theme, files) {
  const at = (f) => (f.startsWith(`${SUB}/`) ? join(theme.dist, f.slice(SUB.length + 1)) : join(dist, f));
  const program = ts.createProgram([...files.map(at), ...GLOBALS], {
    allowJs: true,
    checkJs: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts'],
    types: [],
    skipLibCheck: true,
  });
  const out = [];
  for (const file of files) {
    const source = program.getSourceFile(at(file));
    for (const d of program.getSemanticDiagnostics(source)) {
      const message = ts.flattenDiagnosticMessageText(d.messageText, ' ');
      if (!UNDECLARED.test(message)) continue;
      const { line } = source.getLineAndCharacterOfPosition(d.start ?? 0);
      out.push(`${file}:${line + 1}: ${message.split('. ')[0]} (not in the hooks runtime)`);
    }
  }
  return out;
}

const dist = resolve(arg('--dist', 'dist'));
const out = resolve(arg('--out', 'plugin/hooks/core'));
const refusals = [];
// From the pane's own folder, never from `--dist` or `cwd` (D337, D338): the dependency the pane pins.
const theme = themeOf(resolve(arg('--theme', join(HERE, '..', 'node_modules', '@uluops', 'agent-pane-theme'))), refusals);
const values = closureOf(dist, theme, ENTRIES.map((e) => `${e}.js`), '.js', refusals);
// Every module that runs gets its declarations, so the plugin can import any of them typed (`cells.js` is
// a value import of `frame.js` that no declaration of `frame` names), with the types those declarations name.
const types = closureOf(dist, theme, values.map((f) => f.replace(/\.js$/, '.d.ts')), '.d.ts', refusals);
if (refusals.length === 0) refusals.push(...undeclaredIn(dist, theme, values));

if (refusals.length > 0) {
  console.error(`build-plugin: the core cannot run in a hooks module; nothing copied:\n  ${refusals.join('\n  ')}`);
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, SUB), { recursive: true });
for (const file of [...values, ...types]) {
  if (file.startsWith(`${SUB}/`)) copyFileSync(join(theme.dist, file.slice(SUB.length + 1)), join(out, file));
  else writeFileSync(join(out, file), rewritten(join(dist, file), theme));
}
const fromTheme = [...values, ...types].filter((f) => f.startsWith(`${SUB}/`)).length;
console.log(`build-plugin: ${values.length} modules and ${types.length} declarations from ${ENTRIES.join(' + ')} copied to ${out} (${fromTheme} of them ${THEME}'s, in ${SUB}/)`);
// The plugin's own copy, not a test's `--out`: its contents changed, so its version does (scripts/plugin-version.mjs).
if (out === resolve(join(HERE, '..', 'plugin', 'hooks', 'core'))) console.log(`build-plugin: plugin version ${writePluginVersion()}`);
