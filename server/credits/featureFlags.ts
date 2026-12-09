// Single switch to hide/disable the pay-per-use credit system without
// deleting any of it. Flip back to `true` to re-enable — every gating point
// below (wallet spend, insights redaction) reads this one constant, so no
// other file needs to change when it's toggled either way.
export const CREDITS_ENABLED = false;
