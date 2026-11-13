// A file row's tape: a mark per operation, keyed by the word the files header names it with (D175).
// Its own module, so `project` keeps one export and the header's key can't drift from the tape it keys.
export const TAPE: Readonly<Record<string, string>> = { read: '·', search: '∘', glob: '∗', edit: '▪', write: '█' };
