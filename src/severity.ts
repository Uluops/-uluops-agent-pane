// The finding severities of the event contract (event-0.3), in one place: `findings.ts` writes them
// into `report_ready` and `fold.ts` refuses anything else, so two lists could drift apart and turn
// every report with the dropped word into a skipped record (ship run #26, code-auditor).

export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;

export type Severity = (typeof SEVERITIES)[number];

export function isSeverity(value: unknown): value is Severity {
  return typeof value === 'string' && (SEVERITIES as readonly string[]).includes(value);
}
