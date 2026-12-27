// The `$.state` contract (`plugin/types/index.d.ts`) restates the core's shapes, because the engine takes
// only a self-contained contract. Writing `adapt`'s output into them catches a core change one way only: a
// field the core adds as optional, or a field it widens, still assigns (run #47). These assertions check exact
// equality at type-check time (`tsc` over the plugin with the engine's types), so a drift either way fails there.
import { expect, test } from 'claude-code/testing'

import type { AgentCarry, Early, HeldBody, PaneEvent } from '../types'
import type { AgentCarry as CoreCarry, Early as CoreEarly } from '../hooks/core/adapter_a.js'
import type { HeldBody as CoreBody } from '../hooks/core/body.js'
import type { PaneEvent as CorePaneEvent } from '../hooks/core/normalize.js'

/** `true` only when `A` and `B` are the same type. Mutual assignability is not enough: an optional field on one
 *  side assigns both ways (shown failing as the control before this form was used). */
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false

const carry: Same<AgentCarry, CoreCarry> = true
const event: Same<PaneEvent, CorePaneEvent> = true
const heard: Same<Early, CoreEarly> = true
const body: Same<HeldBody, CoreBody> = true

test('the restated contract is the core shape, both ways (checked by tsc; this keeps the file in the suite)', () => {
  expect([carry, event, heard, body]).toEqual([true, true, true, true])
})
