// Single switch to hide the pay-per-use credit UI without deleting any of
// it. Mirrors server/credits/featureFlags.ts (the server enforces the
// matching behavior — never blocking/charging — independently). Flip back
// to `true` to re-enable the credit balance badge, buy-credits modal, and
// simulation cost display.
export const CREDITS_ENABLED = false;
