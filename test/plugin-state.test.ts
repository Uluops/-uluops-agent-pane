// R3-2 (main spec §11.1, D316; R3-0): a hot reload resets a hooks module's own variables and keeps `$.state`, so
// the plugin keeps nothing it draws or writes anywhere else. `claude plugin test` cannot reload a module, so this
// holds the source to it: every top-level statement of `register.tsx` is an import, a type, a function, or a
// `const` bound to a value that cannot be changed in place (a literal, a function, an `atom(...)`, which is
// frozen). A `let`, a `var`, or a `const` holding a `Map`, an array or an object literal is refused.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../../plugin/hooks/register.tsx', import.meta.url), 'utf8');

/** Each top-level statement that could hold state across hook calls, by its first line. */
function heldState(text: string): string[] {
  const file = ts.createSourceFile('register.tsx', text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const inert = (init: ts.Expression | undefined): boolean => {
    if (init === undefined) return false;
    if (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) return inert(init.expression);
    if (ts.isStringLiteral(init) || ts.isNumericLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) return true;
    if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return true;
    return ts.isCallExpression(init) && ts.isIdentifier(init.expression) && init.expression.text === 'atom';
  };
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) continue;
    if (ts.isFunctionDeclaration(statement)) continue;
    if (ts.isVariableStatement(statement)) {
      const isConst = (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;
      if (isConst && statement.declarationList.declarations.every((d) => inert(d.initializer))) continue;
    }
    out.push(statement.getText(file).split('\n')[0] ?? '');
  }
  return out;
}

test('R3-2: register.tsx keeps no state of its own, so a hot reload loses nothing', () => {
  assert.deepEqual(heldState(source), []);
  // Not inert: it reads the real file's statements, the hooks among them.
  assert.match(source, /export const register: Register/);
});

test('R3-2 control: a module variable, a mutable const and a top-level call are each refused', () => {
  for (const planted of ['let seen = 0', 'const cache = new Map<string, number>()', 'const held: string[] = []', 'const box = { n: 0 }', 'void start()']) {
    assert.deepEqual(heldState(`${source}\n${planted}\n`), [planted], planted);
  }
});
