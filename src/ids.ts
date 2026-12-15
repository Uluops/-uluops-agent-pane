// The id patterns both front ends check by (spec §5.3). Pure, with no Node in it, so the in-session pane's copy
// (`build:plugin`) checks ids by the same pattern the follower does.

/** §5.3. The same pattern guards the spool path and `--session`. */
export const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;
