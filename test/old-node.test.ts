// PC-5 on a Node too old to parse the package (consumer-validate run #92, dx I-1, tracker 223af432): the README says an
// older Node is refused by name, but Node 12.22 (Ubuntu 22.04's apt `nodejs`) stopped at `SyntaxError: Unexpected token
// '.'` in `dist/cli.js`, because the check lived in `command.js`, loaded after `cli.js` had to parse, and both use
// syntax Node 12 can't read. The check now runs from `floor.js`, which `cli.js` imports statically. This test holds
// what Node 12 has to parse before the check runs, `cli.js` and everything it imports statically, to ES2019 syntax,
// and holds that set to those two files, so the refusal can't quietly move behind a module that needs a newer Node.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const DIST = new URL('../../dist/', import.meta.url);

/** The files of the package that load when `cli.js` loads, before any of its code runs: its static imports, transitively. */
function staticClosure(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const file = ts.createSourceFile(name, readFileSync(new URL(name, DIST), 'utf8'), ts.ScriptTarget.Latest, true);
    for (const statement of file.statements) {
      const specifier = ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) ? statement.moduleSpecifier : undefined;
      if (specifier === undefined || !ts.isStringLiteral(specifier)) continue;
      if (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly) continue;
      if (specifier.text.startsWith('./')) visit(specifier.text.slice(2));
    }
  };
  visit(entry);
  return [...seen].sort();
}

/** Each use of syntax newer than ES2019 (what Node 12's V8 7.8 lacks), as `file:line what`. */
function newerSyntax(name: string, text = readFileSync(new URL(name, DIST), 'utf8')): string[] {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const at = (node: ts.Node, what: string): void => {
    found.push(`${name}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1} ${what}`);
  };
  const newer: Partial<Record<ts.SyntaxKind, string>> = {
    [ts.SyntaxKind.QuestionQuestionToken]: '??',
    [ts.SyntaxKind.QuestionQuestionEqualsToken]: '??=',
    [ts.SyntaxKind.BarBarEqualsToken]: '||=',
    [ts.SyntaxKind.AmpersandAmpersandEqualsToken]: '&&=',
  };
  const visit = (node: ts.Node, inFunction: boolean): void => {
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node)) && node.questionDotToken !== undefined) at(node, '?.');
    if (ts.isBinaryExpression(node)) {
      const what = newer[node.operatorToken.kind];
      if (what !== undefined) at(node, what);
      if (node.operatorToken.kind === ts.SyntaxKind.InKeyword && ts.isPrivateIdentifier(node.left)) at(node, '#x in');
    }
    if (ts.isNumericLiteral(node) && node.getText(file).includes('_')) at(node, 'numeric separator');
    if (ts.isClassStaticBlockDeclaration(node)) at(node, 'static block');
    if (!inFunction && (ts.isAwaitExpression(node) || (ts.isForOfStatement(node) && node.awaitModifier !== undefined))) at(node, 'top-level await');
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral && /\/[a-z]*[dv][a-z]*$/.test(node.getText(file))) at(node, 'regex flag d or v');
    ts.forEachChild(node, (child) => visit(child, inFunction || ts.isFunctionLike(node) || ts.isClassStaticBlockDeclaration(node)));
  };
  visit(file, false);
  return found;
}

test('PC-5: what loads before the Node check is cli.js and floor.js only', () => {
  assert.deepEqual(staticClosure('cli.js'), ['cli.js', 'floor.js']);
});

test('PC-5: cli.js and floor.js parse on Node 12 (no syntax newer than ES2019)', () => {
  const files = staticClosure('cli.js');
  assert.ok(files.length > 0);
  assert.deepEqual(files.flatMap((name) => newerSyntax(name)), []);
});

test('PC-5: the syntax check finds each newer form, and passes what Node 12 reads (control)', () => {
  const newer = ['a?.b;', 'a?.[0];', 'f?.();', 'a ?? b;', 'a ??= b;', 'a ||= b;', 'a &&= b;', '1_000;', 'class C { static { } }',
    'class C { #x = 1; has(o) { return #x in o; } }', 'await p;', 'for await (const x of xs) {}', '/a/d;', '/a/v;'];
  for (const snippet of newer) assert.equal(newerSyntax('snippet.js', snippet).length, 1, snippet);
  const older = ['a && a.b;', 'a == null ? b : a;', 'async function f() { await p; for await (const x of xs) {} }', 'class C { #x = 1; }',
    'import(\'./a.js\');', 'import.meta.url;', '/a/gimsuy;', '10n;', 'const { a, ...rest } = o;'];
  for (const snippet of older) assert.deepEqual(newerSyntax('snippet.js', snippet), [], snippet);
});
