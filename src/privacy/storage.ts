/** Health-related UI state is session-only, never optional persistent
 * tracking. Deleting a report/signing out clears this namespace. */
export const sensitiveSessionStorage = {
  getItem(key: string): string | null {
    try { return window.sessionStorage.getItem(key); } catch { return null; }
  },
  setItem(key: string, value: string): void {
    try { window.sessionStorage.setItem(key, value); } catch { /* server remains authoritative */ }
  },
  removeItem(key: string): void {
    try { window.sessionStorage.removeItem(key); } catch { /* no browser storage */ }
  },
};
