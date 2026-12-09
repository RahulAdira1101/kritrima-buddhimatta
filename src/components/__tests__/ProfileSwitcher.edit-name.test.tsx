// @vitest-environment jsdom
/**
 * Confirms that editing a family member's display name updates the switcher
 * button label immediately after saving — without a full page reload.
 *
 * Flow under test:
 *   1. ProfileSwitcher mounts with two profiles; "Alice" is active.
 *   2. User opens the dropdown and clicks the edit pencil for "Alice".
 *   3. User clears the name field and types "Alice Updated".
 *   4. User clicks Save.
 *   5. The PATCH /api/profiles/:id request is intercepted and returns success.
 *   6. The component re-fetches profiles (GET /api/profiles) and the updated
 *      name is returned.
 *   7. The switcher button now shows "Alice Updated".
 *   8. The onSwitch callback was invoked once (tells Dashboard to refresh).
 *   9. window.location.reload was never called (no full page reload).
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

const BOB: PatientProfileSummary = {
  id: 2,
  displayName: 'Bob',
  relationship: 'spouse',
  approxAge: 37,
  sex: 'male',
  isPrimary: false,
  isActive: false,
  hasMixedNames: false,
};

// After a successful PATCH, the re-fetch returns Alice with the updated name.
const ALICE_UPDATED: PatientProfileSummary = { ...ALICE, displayName: 'Alice Updated' };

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

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Build the GET /api/profiles response body. */
function profilesResponse(profiles: PatientProfileSummary[]) {
  return {
    activeProfileId: profiles.find((p) => p.isActive)?.id ?? null,
    unassignedCount: 0,
    profiles,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ProfileSwitcher — edit name updates switcher button instantly', () => {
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

  it('shows the new name in the switcher button after saving, without a page reload', async () => {
    // Fetch sequence:
    //   call 1: initial GET /api/profiles      → Alice + Bob
    //   call 2: PATCH /api/profiles/1          → { success }
    //   call 3: GET /api/profiles (after save) → Alice Updated + Bob
    setupFetchSequence(
      () => jsonOk(profilesResponse([ALICE, BOB])),
      () => jsonOk({ success: true }),
      () => jsonOk(profilesResponse([ALICE_UPDATED, BOB])),
    );

    render(<ProfileSwitcher onSwitch={onSwitch} />);

    // ── Step 1: Switcher button shows "Alice" ─────────────────────────────────
    const switcherBtn = await screen.findByTestId('button-profile-switcher');
    expect(switcherBtn).toHaveTextContent('Alice');

    // ── Step 2: Open the dropdown ─────────────────────────────────────────────
    fireEvent.click(switcherBtn);

    // ── Step 3: Click the edit pencil for Alice (id=1) ────────────────────────
    const editBtn = await screen.findByTestId('button-edit-profile-1');
    fireEvent.click(editBtn);

    // ── Step 4: The inline edit form is now shown ─────────────────────────────
    const nameInput = await screen.findByPlaceholderText('Name');
    expect(nameInput).toBeInTheDocument();
    // The input is pre-filled with the current name.
    expect((nameInput as HTMLInputElement).value).toBe('Alice');

    // ── Step 5: Clear and type the new name ───────────────────────────────────
    fireEvent.change(nameInput, { target: { value: 'Alice Updated' } });
    expect((nameInput as HTMLInputElement).value).toBe('Alice Updated');

    // ── Step 6: Click Save ────────────────────────────────────────────────────
    const saveBtn = screen.getByRole('button', { name: /save/i });
    fireEvent.click(saveBtn);

    // ── Step 7: Switcher button label updates to "Alice Updated" ─────────────
    await waitFor(() => {
      expect(screen.getByTestId('button-profile-switcher')).toHaveTextContent(
        'Alice Updated',
      );
    });

    // ── Step 8: onSwitch was called (Dashboard refresh triggered) ─────────────
    expect(onSwitch).toHaveBeenCalledTimes(1);

    // ── Step 9: No full page reload occurred ──────────────────────────────────
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  it('calls onSwitch exactly once after a successful edit, not on failure', async () => {
    // Fetch sequence:
    //   call 1: initial GET /api/profiles → Alice + Bob
    //   call 2: PATCH /api/profiles/1     → 500 error
    setupFetchSequence(
      () => jsonOk(profilesResponse([ALICE, BOB])),
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'Server error' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    );

    render(<ProfileSwitcher onSwitch={onSwitch} />);

    const switcherBtn = await screen.findByTestId('button-profile-switcher');
    fireEvent.click(switcherBtn);

    const editBtn = await screen.findByTestId('button-edit-profile-1');
    fireEvent.click(editBtn);

    const nameInput = await screen.findByPlaceholderText('Name');
    fireEvent.change(nameInput, { target: { value: 'Alice Fail' } });

    const saveBtn = screen.getByRole('button', { name: /save/i });
    fireEvent.click(saveBtn);

    // Error message appears (the API error text is surfaced verbatim) and onSwitch is NOT called.
    await waitFor(() => {
      expect(screen.getByText(/server error/i)).toBeInTheDocument();
    });

    expect(onSwitch).not.toHaveBeenCalled();
    // Switcher button still shows the original name.
    expect(screen.getByTestId('button-profile-switcher')).toHaveTextContent('Alice');
  });
});
