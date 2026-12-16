import type { PaneEvent } from './normalize.js';
import { type Source } from './words.js';
import type { ReportView } from './regions.js';
export type { Source } from './words.js';
export interface Body {
    readonly source: Source;
    readonly text: string;
    /** The last line's time, so a read made in replay is the read made live. Null with no timed line. */
    readonly lastMs: number | null;
}
/** `gone`: the file can't be opened. `changed_shape`: it opened, and nothing in it reads as text.
 *  `source not found`: a source was asked for and the transcript holds none of it (recorder spec §6.6). */
export type BodyRead = {
    readonly ok: true;
    readonly body: Body;
} | {
    readonly ok: false;
    readonly reason: 'gone' | 'changed_shape' | 'source not found';
};
/** The body, by §5.2.5's order, or, given a source, that source's text and no other (recorder spec §6.6):
 *  the pane draws a fact's verdict under its source's word, and another source's text under it would make
 *  the label false. Pure: `readBody` hands it a file's lines, the plugin a transcript's (R3-5). */
export declare function bodyOf(lines: Iterable<string>, source?: Source): BodyRead;
export declare const UNREAD: Readonly<Record<Exclude<BodyRead, {
    ok: true;
}>['reason'], string>>;
/** What a read gives the view (§5.2.5, §7.1): a tail says it isn't a report, and a read with no stop
 *  says so; a read that failed says why, never a blank pane. With a fact (`asked`), the label is the
 *  fact's source, so it says what the verdict's prefix says (recorder spec §6.6); with none, the label
 *  says what was read, and a stopped agent's handback or final text needs none. */
export declare function viewOf(read: BodyRead, stopped: boolean, asked?: Source): ReportView;
/** A body as the in-session pane holds it (R3-5): its text cut to `BODY_CAP` bytes on a character's edge, and
 *  the whole text's size, so the cut is said as `cleanBody` says it. */
export interface HeldBody {
    readonly source: Source;
    readonly text: string;
    readonly bytes: number;
    readonly lastMs: number | null;
}
/** `text` in at most `cap` bytes of UTF-8, never half a character, and its whole size. */
export declare function capped(text: string, cap?: number): {
    readonly text: string;
    readonly bytes: number;
};
/** A held body as a read: the source asked for, or the held one; another source is `source not found`, since
 *  only one source's text is held (recorder spec §6.6). */
export declare function heldRead(held: HeldBody, asked?: Source): BodyRead;
/** `viewOf` over a held body: the cut it was held at is said in R1's words. */
export declare function heldView(held: HeldBody, stopped: boolean, asked?: Source): ReportView;
/** `measure` (`report.ts`) without Node: the bytes and sha256 of the body as read, before it is cleaned or cut. */
export declare function digestOf(text: string): Promise<{
    readonly bytes: number;
    readonly sha256: string;
}>;
/** The `report_ready` a body makes, as the follower makes it (`pipeline.ts`'s `readReports`): measured whole,
 *  before it is cleaned or cut, its findings from its last block (`findings.ts`). */
export declare function reportReady(session: string, agent: string, source: Source, text: string, t: number): Promise<PaneEvent[]>;
