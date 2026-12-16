import { type Doc } from './gate.js';
import type { LineRecord } from './ingest.js';
/** The message id of an assistant line, or undefined. */
export declare function messageOf(line: Doc): string | undefined;
/** A plain user line: no tool_result in it. `normalize` decides what it means; this only joins. */
export declare function isStart(line: Doc): boolean;
/** Each assistant line marked with its message's last stamp among `records` (recorder spec D279), in order. */
export declare function marked(records: readonly LineRecord[]): LineRecord[];
