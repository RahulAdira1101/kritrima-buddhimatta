// @vitest-environment jsdom
/**
 * Confirms that adding a brand-new family member updates the switcher
 * button label immediately after the add completes — without a full page
 * reload.
 *
 * Flow under test (handleAdd → createProfile → doSwitch → load + onSwitch):
 *   1. ProfileSwitcher mounts with one existing profile; "Alice" is active.
 *   2. User opens the dropdown and clicks "Add family member".
 *   3. User types a name for the new member and clicks Add.
 *   4. The POST /api/profiles request is intercepted and returns a new id.
 *   5. The component re-fetches profiles (GET /api/profiles).
 *   6. doSwitch makes the new profile active (PATCH /api/profiles/active).
 *   7. The component re-fetches profiles again, now with the new member active.
 *   8. The switcher button shows the new member's name.
 *   9. The onSwitch callback was invoked (tells Dashboard to refresh).
 *  10. window.location.reload was never called (no full page reload).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProfileSwitcher from '../ProfileSwitcher';
import type { PatientProfileSummary } from '../../services/profileService';

// ── Fixture data ──────────────────────────────────────────────────────────────

const ALICE: PatientProfileSummary = {
  id: 1,
  displayName: 'Alice',
  relationship: 'self',
  approxAge: 35,
  sex: 'female',
  isPrimary: true,
  isActive: true,
  hasMixedNames: false,
};

// After createProfile succeeds, load() returns the new member (not yet active).
const CHARLIE_NEW: PatientProfileSummary = {
  id: 3,
  displayName: 'Charlie',
  relationship: 'family member',
  approxAge: null,
  sex: null,
  isPrimary: false,
  isActive: false,
  hasMixedNames: false,
};

// After doSwitch succeeds, the re-fetch returns Charlie as the active profile.
const CHARLIE_ACTIVE: PatientProfileSummary = { ...CHARLIE_NEW, isActive: true };
const ALICE_INACTIVE: PatientProfileSummary = { ...ALICE, isActive: false };

// ── Fetch mock helpers ────────────────────────────────────────────────────────

type FetchHandler = () => Promise<Response>;

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function setupFetchSequence(...handlers: FetchHandler[]) {
  let call = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      const h = handlers[call] ?? handlers[handlers.length - 1];
      call++;
      return h();
    }),
  );
}

/** Build the GET /api/profiles response body. */
function profilesResponse(profiles: PatientProfileSummary[]) {
  return {
    activeProfileId: profiles.find((p) => p.isActive)?.id ?? null,
    unassignedCount: 0,
    profiles,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ProfileSwitcher — adding a new family member updates switcher button instantly', () => {
  const onSwitch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    // Stub window.location.reload so we can assert it was never triggered.
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: vi.fn() },
      writable: true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the new member in the switcher button after adding, without a page reload', async () => {
    // Fetch sequence:
    //   call 1: initial GET /api/profiles          → Alice only
    //   call 2: POST /api/profiles (createProfile)  → { success, id: 3 }
    //   call 3: GET /api/profiles (after create)     → Alice + Charlie (not active yet)
    //   call 4: PATCH /api/profiles/active (switch)  → { success }
    //   call 5: GET /api/profiles (after switch)     → Alice inactive + Charlie active
    setupFetchSequence(
      () => jsonOk(profilesResponse([ALICE])),
      () => jsonOk({ success: true, id: 3 }),
      () => jsonOk(profilesResponse([ALICE, CHARLIE_NEW])),
      () => jsonOk({ success: true }),
      () => jsonOk(profilesResponse([ALICE_INACTIVE, CHARLIE_ACTIVE])),
    );

    render(<ProfileSwitcher onSwitch={onSwitch} />);

    // ── Step 1: Switcher button shows "Alice" ─────────────────────────────────
    const switcherBtn = await screen.findByTestId('button-profile-switcher');
    expect(switcherBtn).toHaveTextContent('Alice');

    // ── Step 2: Open the dropdown ─────────────────────────────────────────────
    fireEvent.click(switcherBtn);

    // ── Step 3: Click "Add family member" to reveal the add form ─────────────
    const addToggleBtn = await screen.findByTestId('button-add-family-member');
    fireEvent.click(addToggleBtn);

    // ── Step 4: Type the new member's name ────────────────────────────────────
    const nameInput = await screen.findByTestId('input-new-profile-name');
    fireEvent.change(nameInput, { target: { value: 'Charlie' } });
    expect((nameInput as HTMLInputElement).value).toBe('Charlie');

    // ── Step 5: Click Add ──────────────────────────────────────────────────────
    const saveNewBtn = screen.getByTestId('button-save-new-profile');
    fireEvent.click(saveNewBtn);

    // ── Step 6: Switcher button label updates to "Charlie" ────────────────────
    await waitFor(() => {
      expect(screen.getByTestId('button-profile-switcher')).toHaveTextContent('Charlie');
    });

    // ── Step 7: onSwitch was called (Dashboard refresh triggered) ─────────────
    expect(onSwitch).toHaveBeenCalledTimes(1);

    // ── Step 8: No full page reload occurred ──────────────────────────────────
    expect(window.location.reload).not.toHaveBeenCalled();
  });
});
