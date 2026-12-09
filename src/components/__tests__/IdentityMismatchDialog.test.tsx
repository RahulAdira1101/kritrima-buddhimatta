// @vitest-environment jsdom
/**
 * Covers two gaps fixed alongside the identity-guard review:
 *  1. A "different_person" verdict now offers a way back to the profile the
 *     patient was actually viewing (active profile), not just "add family
 *     member" / "defer" — a false-positive age/sex heuristic must never
 *     strand a real user.
 *  2. An unreadable-name report gets dedicated copy instead of the
 *     similarity-score-flavored "this looks like it might be for X" text,
 *     which doesn't make sense when no name was read at all.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IdentityMismatchDialog, { type PendingIdentityReview } from '../IdentityMismatchDialog';

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }),
  );
}

describe('IdentityMismatchDialog', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() => jsonOk({ success: true })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('offers "still <active profile>" override on a different_person verdict, and it attaches to the active profile', async () => {
    const review: PendingIdentityReview = {
      reportId: 'r1',
      confidence: 'different_person',
      matchedProfileId: 2,
      matchedProfileName: 'Dad',
      extractedName: 'Ramesh Karki',
      reasons: ['Name does not resemble any existing profile closely enough.'],
      activeProfileId: 1,
      activeProfileName: 'Me',
    };
    const onResolved = vi.fn();
    render(<IdentityMismatchDialog review={review} onResolved={onResolved} onDismiss={vi.fn()} />);

    // Suggested-profile button (matched profile, not the active one).
    expect(screen.getByTestId('button-confirm-same-person')).toHaveTextContent('Attach to Dad instead');

    // The override that previously did not exist for different_person.
    const stillMeBtn = screen.getByTestId('button-confirm-active-profile');
    expect(stillMeBtn).toHaveTextContent('Still Me');

    fireEvent.click(stillMeBtn);

    await waitFor(() => expect(onResolved).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith(
      '/api/reports/r1/profile',
      expect.objectContaining({ body: JSON.stringify({ profileId: 1 }) }),
    );
  });

  it('does not show the active-profile override when the match already is the active profile', () => {
    const review: PendingIdentityReview = {
      reportId: 'r1',
      confidence: 'uncertain',
      matchedProfileId: 1,
      matchedProfileName: 'Me',
      extractedName: 'M. Karki',
      reasons: ['Name similarity to "Me": 70%.'],
      activeProfileId: 1,
      activeProfileName: 'Me',
    };
    render(<IdentityMismatchDialog review={review} onResolved={vi.fn()} onDismiss={vi.fn()} />);

    expect(screen.getByTestId('button-confirm-same-person')).toHaveTextContent("Yes, that's correct");
    expect(screen.queryByTestId('button-confirm-active-profile')).toBeNull();
  });

  it('shows dedicated unreadable-name copy instead of a similarity-score framing', () => {
    const review: PendingIdentityReview = {
      reportId: 'r1',
      confidence: 'uncertain',
      matchedProfileId: 1,
      matchedProfileName: 'Me',
      extractedName: null,
      reasons: ['Could not read a patient name from this report.'],
      activeProfileId: 1,
      activeProfileName: 'Me',
    };
    render(<IdentityMismatchDialog review={review} onResolved={vi.fn()} onDismiss={vi.fn()} />);

    expect(screen.getByText("We couldn't confirm the patient name")).toBeTruthy();
    expect(screen.getByText(/didn't come through clearly/)).toBeTruthy();
    expect(screen.queryByText(/looks like it might be for/)).toBeNull();
    expect(screen.getByTestId('button-confirm-same-person')).toHaveTextContent('This is me');
  });

  it('surfaces the "no existing profiles" edge-case reason in the why-we\'re-asking box', () => {
    const review: PendingIdentityReview = {
      reportId: 'r1',
      confidence: 'uncertain',
      matchedProfileId: 1,
      matchedProfileName: 'Me',
      extractedName: 'Ramesh Karki',
      reasons: ['No existing profiles for this account yet.'],
      activeProfileId: 1,
      activeProfileName: 'Me',
    };
    render(<IdentityMismatchDialog review={review} onResolved={vi.fn()} onDismiss={vi.fn()} />);

    expect(screen.getByText("Why we're asking")).toBeTruthy();
    expect(screen.getByText('No existing profiles for this account yet.')).toBeTruthy();
  });

  it('surfaces the "could not read a patient name" edge-case reason in the why-we\'re-asking box', () => {
    const review: PendingIdentityReview = {
      reportId: 'r1',
      confidence: 'uncertain',
      matchedProfileId: 1,
      matchedProfileName: 'Me',
      extractedName: null,
      reasons: ['Could not read a patient name from this report.'],
      activeProfileId: 1,
      activeProfileName: 'Me',
    };
    render(<IdentityMismatchDialog review={review} onResolved={vi.fn()} onDismiss={vi.fn()} />);

    expect(screen.getByText("Why we're asking")).toBeTruthy();
    expect(screen.getByText('Could not read a patient name from this report.')).toBeTruthy();
  });

  it('hides the "why we\'re asking" box entirely when there are no reasons, instead of rendering an empty box', () => {
    const review: PendingIdentityReview = {
      reportId: 'r1',
      confidence: 'uncertain',
      matchedProfileId: 1,
      matchedProfileName: 'Me',
      extractedName: 'Ramesh Karki',
      reasons: [],
      activeProfileId: 1,
      activeProfileName: 'Me',
    };
    render(<IdentityMismatchDialog review={review} onResolved={vi.fn()} onDismiss={vi.fn()} />);

    expect(screen.queryByText("Why we're asking")).toBeNull();
  });
});
