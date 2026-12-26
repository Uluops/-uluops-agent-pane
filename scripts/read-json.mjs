// A JSON file as data, or an error that names it: a bare `JSON.parse` says where in the text, never which file (run #65).
import { readFileSync } from 'node:fs';

export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${path}: ${error.message}`, { cause: error });
  }
}
