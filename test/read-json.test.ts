// `scripts/read-json.mjs`: the maintainer scripts' JSON reader, whose error names the file (run #66).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

test('readJson answers the data, and an error that names the file, whether it is not JSON or not there', async () => {
  const { readJson } = (await import(new URL('../../scripts/read-json.mjs', import.meta.url).href)) as { readJson: (path: string) => unknown };
  const dir = tempDir('agent-pane-json-');
  const path = join(dir, 'a.json');
  writeFileSync(path, '{"a":1}');
  assert.deepEqual(readJson(path), { a: 1 });
  writeFileSync(path, '{"a":');
  assert.throws(() => readJson(path), (error: Error) => error.message.startsWith(`${path}: `) && error.cause instanceof SyntaxError);
  const gone = join(dir, 'gone.json');
  assert.throws(() => readJson(gone), (error: Error) => error.message.startsWith(`${gone}: `));
});
