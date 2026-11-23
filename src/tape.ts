// A file row's tape: a mark per operation, keyed by the word the files header names it with (D175).
// Its own module, so `project` keeps one export and the header's key can't drift from the tape it keys.
// The marks themselves live in `words.ts`, where the theme fence reads them (recorder spec §6.5).
export { TAPE } from './words.js';
