// Shared by the tests that fold the same events in many orders (trace.test.ts's a1, project.test.ts's h5).
import type { PaneEvent } from '../src/normalize.js';

/** A seeded shuffle that keeps every call's start before its end, as the order assumption requires (§2.1). */
export function shuffled(events: readonly PaneEvent[], seed: number): PaneEvent[] {
  let s = seed >>> 0;
  const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const out = [...events];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as PaneEvent, out[i] as PaneEvent];
  }
  const key = (e: PaneEvent) => `${e.agent_instance_id} ${String(e.data['call_id'])}`;
  const startAt = new Map<string, number>();
  out.forEach((e, i) => {
    if (e.type === 'tool_call' && e.data['phase'] === 'start') startAt.set(key(e), i);
  });
  out.forEach((e, i) => {
    const at = startAt.get(key(e));
    if (e.type === 'tool_call' && e.data['phase'] !== 'start' && at !== undefined && at > i) {
      [out[i], out[at]] = [out[at] as PaneEvent, e];
      startAt.set(key(e), i);
    }
  });
  return out;
}
