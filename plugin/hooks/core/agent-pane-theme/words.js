export const SOURCE_WORDS = { handback: 'handback', final_text: 'final text', transcript_tail: 'transcript tail' };
export const SOURCE_UNKNOWN = 'source unknown';
export const BODY_HEADS = { none: 'no report', unstopped: 'read with no stop', unavailable: 'report unavailable' };
export const STATE_MARKS = { working: '●', long_tool: '◷', done: '■', blocked: '⏸', stalled: '◌', error: '✖' };
export const STATE_WORDS = { working: null, long_tool: 'in tool', done: null, blocked: 'BLOCKED', stalled: 'STALLED', error: 'ERROR' };
export const STOPPED_WORDS = { interrupt: 'interrupted', session: 'session ended' };
export const SPEC_WORDS = ['blocked', 'stalled', 'error', 'failed', 'failing', 'interrupted', 'in tool', 'session ended'];
export const DEFAULT_LABELS = { token_meter: 'TOKENS', file_ledger: 'FILES', findings: 'FINDINGS', counters: 'ACTIVITY', report: 'REPORT' };
export const COUNT_WORDS = {
    reported: 'reported',
    pending: 'pending',
    ready: 'ready',
    uncounted: 'not counted',
    read: 'read',
    written: 'written',
    waited: 'waited',
    tools: 'tools',
};
export const SEVERITY_MARKS = { critical: '▲', high: '▲', medium: '●', low: '○', info: '○', unrated: '○' };
export const TAPE = { read: '·', search: '∘', glob: '✻', edit: '▪', write: '█' };
export const BAND_MARKS = { spark: '▁▂▃▄▅▆▇', open: '▬', stop: '■', held: '⏸', writing: '⋯' };
export const LIST_WORDS = {
    mainThread: 'main thread',
    asks: 'asks',
    ask: 'ask',
    working: 'working',
    nothingWorking: 'nothing working',
    turnOver: 'turn over',
    back: 'back',
    sincePrompt: 'since your prompt',
    last: 'last',
    nothingWaiting: 'nothing waiting',
    noRoom: 'no room for details',
    waiting: 'WAITING ON YOU',
    rest: 'EVERYTHING ELSE',
    asking: 'asking',
    yourTurn: 'your turn',
    stalled: 'stalled',
    headless: 'headless',
    ended: 'ended',
    unknown: 'unknown',
    counting: 'counting',
    agents: 'agents',
    agentTok: 'agent tok',
    failed: 'failed to read',
    viewFailed: 'view failed',
    error: 'error',
    older: 'older',
};
export const LIST_FENCED = [
    LIST_WORDS.asking,
    LIST_WORDS.yourTurn,
    LIST_WORDS.mainThread,
    LIST_WORDS.nothingWorking,
    LIST_WORDS.nothingWaiting,
    LIST_WORDS.turnOver,
    LIST_WORDS.sincePrompt,
    LIST_WORDS.noRoom,
];
export const CUT = '…';
export const PAINT_MARKS = ['·', '—', '›', '~', '↓', CUT, '#', '+', '⚠'];
const lower = (word) => word.toLowerCase();
export const PANE_WORDS = [
    ...new Set([
        ...Object.values(STATE_WORDS).filter((word) => word !== null),
        'working',
        'done',
        ...Object.values(STOPPED_WORDS),
        ...SPEC_WORDS,
        ...Object.values(DEFAULT_LABELS),
        ...Object.values(SOURCE_WORDS),
        SOURCE_UNKNOWN,
        ...Object.values(BODY_HEADS),
        ...Object.values(COUNT_WORDS),
        ...LIST_FENCED,
    ].map(lower)),
].sort();
export const PANE_MARKS = [
    ...new Set([
        ...Object.values(STATE_MARKS),
        ...Object.values(SEVERITY_MARKS),
        ...Object.values(TAPE),
        ...Array.from(BAND_MARKS.spark),
        BAND_MARKS.open,
        BAND_MARKS.stop,
        BAND_MARKS.held,
        BAND_MARKS.writing,
        ...PAINT_MARKS,
    ]),
].sort();
