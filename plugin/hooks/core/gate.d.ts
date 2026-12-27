export type Doc = Record<string, unknown>;
export type Source = 'lines' | 'tokens' | 'tools' | 'names';
/** What a view can't do while a source is stopped, in the order both views say it. */
export declare const STOPPED_SOURCES: readonly (readonly [Source, string])[];
export declare function isDoc(value: unknown): value is Doc;
export declare function blocksOf(line: Doc): Doc[];
/** The only types `normalize` reads. */
export declare function isRead(line: Doc): boolean;
/**
 * A line of another type that holds `usage` is a lost assistant line: 0 of 90,164 real ones
 * do. `message` alone proves nothing, since every real `api-request-blob` has one.
 */
export declare function carriesUsage(line: Doc): boolean;
export declare function lineTime(line: Doc): number;
/** What each bad block was: a call by its tool's name where that's readable, or a result. */
export declare function lostBlocks(line: Doc): string[];
/** Each faulted source and the first field that did it. Fixed text from here, so it can print. */
export declare function faultsOf(line: Doc): Map<Source, string>;
export declare class ShapeGate {
    /** Each stopped source and the field that stopped it first. */
    readonly stopped: Map<Source, string>;
    /** Checked before it prints: it comes from a transcript. */
    version: string;
    /** By agent, because one that resumes on a changed format would hide behind the others. */
    private readonly seen;
    private stop;
    /** Takes one parsed line, or undefined for one that didn't parse. Returns what goes on to `normalize`. */
    admit(agent: string, line: Doc | undefined): Doc | undefined;
    /** Every real meta.json names its agent (1,945 of 1,945). `finished` is absent until true, so it isn't checked. */
    checkMeta(meta: unknown): void;
    /** A main-transcript line that may hold a tool call, or undefined if it didn't parse. It makes no record. */
    checkMain(line: Doc | undefined): void;
    noteVersion(line: Doc): void;
    /**
     * What an agent shows of a lost source, if any does: lines arrive and none can make an event, or
     * assistant lines arrive with no user line before them, since `user` renamed alone carries no
     * `usage` to trip `admit`. Every real agent opens on a user line (1,955 of 1,955 have one), so
     * neither can flicker.
     */
    get lost(): string | undefined;
}
