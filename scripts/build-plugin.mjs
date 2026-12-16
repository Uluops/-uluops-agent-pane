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
// The copy is refused, and nothing is written, when the closure would not run in a hooks module:
//   - an import that is not a relative file of the closure (`node:fs`, a bare package name);
//   - a dynamic `import()` (a module holding one does not load at all);
//   - a reference to a global the hooks runtime does not have (`Buffer`, `process`, `setTimeout`,
//     `console`, `require`), found by type-checking the closure's `.js` against ECMAScript plus the
//     engine's own declarations as pinned in `engine-types/` (R3-6; their `declare global` block is
//     the runtime's globals, so nothing here restates them) and keeping only the diagnostics
//     that say a name is undeclared. Limit: a global read as a property of `globalThis`
//     (`globalThis.process`) is not a name, and the JS checker lets it pass; tested, not caught.
//
// Usage: node scripts/build-plugin.mjs [--dist <dir>] [--out <dir>]   (defaults: dist, plugin/hooks/core)
// Exit 0 with one summary line, or 1 naming every refusal. `npm run build:plugin` builds first.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { writePluginVersion } from './plugin-version.mjs';

const ENTRIES = ['frame', 'adapter_a', 'catch_up', 'pane_r3', 'press'];
const HERE = dirname(fileURLToPath(import.meta.url));
// The pinned engine declarations, every `.d.ts` under `engine-types/` (one file when pinned from the
// bundled copy, two when pinned from a loaded plugin's folder: see `scripts/engine-types.mjs`).
const PIN = join(HERE, '..', 'engine-types');
const GLOBALS = readdirSync(PIN, { recursive: true }).filter((f) => String(f).endsWith('.d.ts')).map((f) => join(PIN, String(f))).sort();
// Matched on the message, not a code list: the checker says "Cannot find name" under at least eleven
// codes (2304, 2552, 2580-2585, 2591-2593), and a list missed `console`'s 2584 on the first run.
const UNDECLARED = /^Cannot find name '/;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : process.argv[i + 1];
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

/** The closure of `starts` under relative imports, mapped to `suffix` files; refusals for everything else. */
function closureOf(dist, starts, suffix, refusals) {
  const seen = new Set();
  const stack = [...starts];
  while (stack.length > 0) {
    const name = stack.pop();
    if (seen.has(name)) continue;
    const path = join(dist, name);
    if (!existsSync(path)) {
      refusals.push(`${name}: not found in ${dist}`);
      continue;
    }
    seen.add(name);
    for (const { spec, dynamic } of specifiersOf(path)) {
      if (dynamic) refusals.push(`${name}: dynamic import(${spec}) (a hooks module holding import() does not load)`);
      else if (!spec.startsWith('./') || spec.includes('/', 2)) refusals.push(`${name}: imports '${spec}' (a hooks module imports only its own plugin's files)`);
      else stack.push(spec.slice(2).replace(/\.js$/, suffix));
    }
  }
  return [...seen].sort();
}

/** Names the closure's `.js` uses that neither ECMAScript nor the hooks runtime declares. */
function undeclaredIn(dist, files) {
  const program = ts.createProgram([...files.map((f) => join(dist, f)), ...GLOBALS], {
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
    const source = program.getSourceFile(join(dist, file));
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
const values = closureOf(dist, ENTRIES.map((e) => `${e}.js`), '.js', refusals);
// Every module that runs gets its declarations, so the plugin can import any of them typed (`cells.js` is
// a value import of `frame.js` that no declaration of `frame` names), with the types those declarations name.
const types = closureOf(dist, values.map((f) => f.replace(/\.js$/, '.d.ts')), '.d.ts', refusals);
if (refusals.length === 0) refusals.push(...undeclaredIn(dist, values));

if (refusals.length > 0) {
  console.error(`build-plugin: the core cannot run in a hooks module; nothing copied:\n  ${refusals.join('\n  ')}`);
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const file of [...values, ...types]) copyFileSync(join(dist, file), join(out, file));
console.log(`build-plugin: ${values.length} modules and ${types.length} declarations from ${ENTRIES.join(' + ')} copied to ${out}`);
// The plugin's own copy, not a test's `--out`: its contents changed, so its version does (scripts/plugin-version.mjs).
if (out === resolve(join(HERE, '..', 'plugin', 'hooks', 'core'))) console.log(`build-plugin: plugin version ${writePluginVersion()}`);
