// @vitest-environment jsdom
/**
 * Confirms that the family profile switcher's edit form protects unsaved
 * changes from being silently discarded.
 *
 * Flow under test:
 *   1. ProfileSwitcher mounts with two profiles; "Alice" is active.
 *   2. User opens the dropdown and clicks the edit pencil for "Alice".
 *   3. User types a new name (dirtying the form).
 *   4a. Clicking outside the dropdown does nothing: the dropdown stays open
 *       and the typed value survives.
 *   4b. Clicking another profile row instead shows a "Discard unsaved
 *       changes?" banner rather than switching immediately.
 *   5a. Clicking "Keep editing" dismisses the banner and leaves the form
 *       (and its unsaved value) intact — no switch happens.
 *   5b. Clicking "Discard" switches to the other profile and clears the form.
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

const BOB_ACTIVE: PatientProfileSummary = { ...BOB, isActive: true };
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

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Opens the dropdown, opens the edit form for a profile, and dirties the name field. */
async function openAndDirtyEditForm(profileId: number, newName: string) {
  const switcherBtn = await screen.findByTestId('button-profile-switcher');
  fireEvent.click(switcherBtn);

  const editBtn = await screen.findByTestId(`button-edit-profile-${profileId}`);
  fireEvent.click(editBtn);

  const nameInput = await screen.findByPlaceholderText('Name');
  fireEvent.change(nameInput, { target: { value: newName } });
  expect((nameInput as HTMLInputElement).value).toBe(newName);

  return nameInput as HTMLInputElement;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ProfileSwitcher — unsaved edit changes are protected', () => {
  const onSwitch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the dropdown open and the typed value intact when clicking outside with unsaved changes', async () => {
    setupFetchSequence(() => jsonOk(profilesResponse([ALICE, BOB])));

    render(
      <div>
        <div data-testid="outside-element">Outside content</div>
        <ProfileSwitcher onSwitch={onSwitch} />
      </div>,
    );

    const nameInput = await openAndDirtyEditForm(1, 'Alice Dirty');

    // Click outside the dropdown/container.
    fireEvent.mouseDown(screen.getByTestId('outside-element'));

    // Dropdown stays open and the edit form (with the typed value) is still present.
    expect(screen.getByPlaceholderText('Name')).toBeInTheDocument();
    expect((screen.getByPlaceholderText('Name') as HTMLInputElement).value).toBe('Alice Dirty');
    // Sanity: it's the same input node, not a re-rendered fresh one that happens to match.
    expect(screen.getByPlaceholderText('Name')).toBe(nameInput);
  });

  it('closes the dropdown on outside click when the edit form has no unsaved changes', async () => {
    setupFetchSequence(() => jsonOk(profilesResponse([ALICE, BOB])));

    render(
      <div>
        <div data-testid="outside-element">Outside content</div>
        <ProfileSwitcher onSwitch={onSwitch} />
      </div>,
    );

    const switcherBtn = await screen.findByTestId('button-profile-switcher');
    fireEvent.click(switcherBtn);

    const editBtn = await screen.findByTestId('button-edit-profile-1');
    fireEvent.click(editBtn);

    // No changes made — form is clean.
    fireEvent.mouseDown(screen.getByTestId('outside-element'));

    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Name')).not.toBeInTheDocument();
    });
  });

  it('shows a "Discard unsaved changes?" banner when clicking another profile row with unsaved edits', async () => {
    setupFetchSequence(() => jsonOk(profilesResponse([ALICE, BOB])));

    render(<ProfileSwitcher onSwitch={onSwitch} />);

    await openAndDirtyEditForm(1, 'Alice Dirty');

    // Click Bob's row instead of saving.
    const bobRow = await screen.findByTestId('option-profile-2');
    fireEvent.click(bobRow);

    expect(await screen.findByText(/discard unsaved changes\?/i)).toBeInTheDocument();
    // No switch has happened yet.
    expect(onSwitch).not.toHaveBeenCalled();
  });

  it('"Keep editing" dismisses the banner and preserves the unsaved form without switching', async () => {
    setupFetchSequence(() => jsonOk(profilesResponse([ALICE, BOB])));

    render(<ProfileSwitcher onSwitch={onSwitch} />);

    await openAndDirtyEditForm(1, 'Alice Dirty');

    const bobRow = await screen.findByTestId('option-profile-2');
    fireEvent.click(bobRow);

    const keepEditingBtn = await screen.findByRole('button', { name: /keep editing/i });
    fireEvent.click(keepEditingBtn);

    // Banner is gone, form is still there with the unsaved value, no switch occurred.
    await waitFor(() => {
      expect(screen.queryByText(/discard unsaved changes\?/i)).not.toBeInTheDocument();
    });
    expect((screen.getByPlaceholderText('Name') as HTMLInputElement).value).toBe('Alice Dirty');
    expect(onSwitch).not.toHaveBeenCalled();
    expect(screen.getByTestId('button-profile-switcher')).toHaveTextContent('Alice');
  });

  it('"Discard" switches to the other profile and clears the edit form', async () => {
    // Fetch sequence:
    //   call 1: initial GET /api/profiles         → Alice (active) + Bob
    //   call 2: POST /api/profiles/active (switch) → { success }
    //   call 3: GET /api/profiles (after switch)   → Alice (inactive) + Bob (active)
    setupFetchSequence(
      () => jsonOk(profilesResponse([ALICE, BOB])),
      () => jsonOk({ success: true }),
      () => jsonOk(profilesResponse([ALICE_INACTIVE, BOB_ACTIVE])),
    );

    render(<ProfileSwitcher onSwitch={onSwitch} />);

    await openAndDirtyEditForm(1, 'Alice Dirty');

    const bobRow = await screen.findByTestId('option-profile-2');
    fireEvent.click(bobRow);

    const discardBtn = await screen.findByRole('button', { name: /^discard$/i });
    fireEvent.click(discardBtn);

    // The switch completed and the switcher button now shows Bob.
    await waitFor(() => {
      expect(screen.getByTestId('button-profile-switcher')).toHaveTextContent('Bob');
    });
    expect(onSwitch).toHaveBeenCalledTimes(1);

    // The dropdown closed after a successful switch, so the edit form is gone too.
    expect(screen.queryByPlaceholderText('Name')).not.toBeInTheDocument();
  });
});
