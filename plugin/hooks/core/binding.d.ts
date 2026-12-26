import { type Roots } from './sessions.js';
export type BindingSource = 'flag' | 'engine' | 'guess';
export interface Binding {
    readonly source: BindingSource;
    readonly sessionId: string;
    /** The launch-cwd slug: the legible label beside the 8-char id (D114). */
    readonly label: string;
    readonly transcript: string;
    /** False when the engine named a session with no file yet: it writes none before its first message (MS-2). */
    readonly present: boolean;
}
export type Refusal = 'invalid_id' | 'invalid_path' | 'outside_root' | 'not_a_file' | 'not_found' | 'ambiguous' | 'engine_invalid' | 'engine_not_found' | 'no_session' | 'cwd_gone';
/** Fixed text: nothing from outside is echoed (§7.4). */
export declare const REFUSAL_TEXT: Readonly<Record<Refusal, string>>;
export type BindResult = ({
    readonly ok: true;
    readonly binding: Binding;
} | {
    readonly ok: false;
    readonly refusal: Refusal;
}) & {
    /** CLAUDE_CODE_SESSION_ID was set and not used: no `claude` process started this one (D146). */
    readonly engineIgnored?: true;
};
export interface BindInput {
    readonly roots: Roots;
    /** Undefined when it has been deleted (`workingFolder`). */
    readonly cwd: string | undefined;
    readonly session?: string | undefined;
    /** CLAUDE_CODE_SESSION_ID, set in every process the session starts. */
    readonly engineSession?: string | undefined;
    /** A `claude` process is this follower's ancestor (D146). Unset counts as no: the variable is then
     *  ignored, so a caller that never checked can't bind by it. */
    readonly engineVouched?: boolean | undefined;
    readonly transcriptPath?: string | undefined;
}
/** Spec §7.5's notice shape, as `view_line` ranks it. */
export interface Notice {
    readonly kind: 'source' | 'bind' | 'guess' | 'skipped' | 'session' | 'file';
    readonly text: string;
}
/** Takes the first route given: `--session`, the engine's id when vouched for, the engine's path, then the `cwd` guess. Refuses, never throws. */
export declare function bind({ roots, cwd, session, engineSession, engineVouched, transcriptPath }: BindInput): BindResult;
/** D146: the session variable didn't bind. It says what that means, not the variable's name (PC-7), and fits 80 columns.
 *  A `bind` notice, a fault: unlike a plain guess, something here named another session. */
export declare const ENGINE_IGNORED: Notice;
/** A guess always speaks (D114). Empty for a bound-by-id session, which has nothing to warn of. */
export declare function bindingNotices(result: BindResult): Notice[];
