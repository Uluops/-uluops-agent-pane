// R3-2 (main spec §11.1, D316; R3-0): a hot reload resets a hooks module's own variables and keeps `$.state`, so
// the plugin keeps nothing it draws or writes anywhere else. `claude plugin test` cannot reload a module, so this
// holds the source to it: every top-level statement of `register.tsx` and of each plugin file it imports
// (`catch_up.ts`, R3-3) is an import, a type, a function, or a `const` bound to a value that cannot be changed in
// place (a literal, a function, an `atom(...)`, which is frozen, or a regular expression without the `g` or `y`
// flag, whose `lastIndex` nothing reads). A `let`, a `var`, or a `const` holding a `Map`, an array or an object
// literal is refused.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../../plugin/hooks/register.tsx', import.meta.url), 'utf8');
const catchUpSource = readFileSync(new URL('../../plugin/hooks/catch_up.ts', import.meta.url), 'utf8');

/** Each top-level statement that could hold state across hook calls, by its first line. */
function heldState(text: string): string[] {
  const file = ts.createSourceFile('register.tsx', text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const inert = (init: ts.Expression | undefined): boolean => {
    if (init === undefined) return false;
    if (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) return inert(init.expression);
    if (ts.isStringLiteral(init) || ts.isNumericLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) return true;
    if (ts.isBinaryExpression(init)) return inert(init.left) && inert(init.right); // `4 * 1024 * 1024`
    if (ts.isRegularExpressionLiteral(init)) return !/[gy][a-z]*$/.test(init.text.slice(init.text.lastIndexOf('/') + 1));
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

test('R3-3: catch_up.ts keeps no state of its own either', () => {
  assert.deepEqual(heldState(catchUpSource), []);
  assert.match(catchUpSource, /export async function catchUpSession/);
  // It reaches `$.state` only through the keeper register.tsx hands it.
  assert.doesNotMatch(catchUpSource, /^import (?!type )[^\n]*from 'claude-code'/m);
  assert.doesNotMatch(catchUpSource, /\$\.state\./);
  assert.match(source, /import \{ catchUpSession, type Keeper \} from '\.\/catch_up\.js'/);
});

test('R3-3 control: a global regular expression is refused, a plain one is not', () => {
  assert.deepEqual(heldState(`const A = /x/g\nconst B = /x/u\n`), ['const A = /x/g']);
});

test('R3-2 control: a module variable, a mutable const and a top-level call are each refused', () => {
  for (const planted of ['let seen = 0', 'const cache = new Map<string, number>()', 'const held: string[] = []', 'const box = { n: 0 }', 'void start()']) {
    assert.deepEqual(heldState(`${source}\n${planted}\n`), [planted], planted);
  }
});

test('ship run #77: the id rules the plugin restates are the originals', () => {
  const rule = (file: string, name: string) => new RegExp(`const ${name} = (/.*/);?\\n`).exec(readFileSync(file, 'utf8'))?.[1];
  for (const [name, original] of [['AGENT_FILE', 'src/sessions.ts'], ['SESSION_ID', 'src/ids.ts'], ['SLUG', 'src/sessions.ts']] as const) {
    assert.ok(rule('plugin/hooks/catch_up.ts', name), name);
    assert.equal(rule('plugin/hooks/catch_up.ts', name), rule(original, name), name);
  }
});

test('ship run #81: the folder a session is filed under is named by one rule, restated twice', () => {
  const rule = (file: string) => /slugOf\b[^\n]*\n?[^\n]*?\.replace\((\/[^\n]+?\/g), '-'\)/.exec(readFileSync(file, 'utf8'))?.[1];
  assert.equal(rule('src/sessions.ts'), '/[^A-Za-z0-9]/g');
  assert.equal(rule('plugin/hooks/catch_up.ts'), rule('src/sessions.ts'));
});
