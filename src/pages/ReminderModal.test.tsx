/**
 * @vitest-environment jsdom
 *
 * Tests that the real ReminderModal component (from Dashboard.tsx) correctly
 * computes and displays completedCount, nextMilestone, and the progress bar
 * from the dietProgress prop, and that the POST /api/weekly-checkin payload
 * matches exactly what the UI shows.
 *
 * dietProgress is sourced through the same path production uses:
 *   1. Seed localStorage with a JSON-serialised DietProgress
 *   2. Parse it back out (mirroring DietProgressTracker's localProgress())
 *   3. Pass the resulting object as the dietProgress prop to ReminderModal
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ReminderModal, RECOVERY_MILESTONES, type DietProgress, type MilestoneEntry } from './Dashboard';

// ─── Helpers ─────────────────────────────────────────────────────────────────

type MilestoneId = typeof RECOVERY_MILESTONES[number]['id'];

/** Build a DietProgress with the listed milestones marked complete. */
function buildProgress(completedIds: MilestoneId[], startDate = '2025-01-01'): DietProgress {
  return {
    startDate,
    milestones: Object.fromEntries(
      RECOVERY_MILESTONES.map(m => [
        m.id,
        {
          completed: (completedIds as string[]).includes(m.id),
          completedAt: (completedIds as string[]).includes(m.id) ? '2025-03-01' : null,
          note: '',
        } satisfies MilestoneEntry,
      ])
    ),
  };
}

const STORAGE_KEY = 'kb_diet_progress_test@example.com';

/**
 * Seed localStorage and read the value back through JSON.parse —
 * the same path DietProgressTracker's localProgress() uses before
 * passing the result as the dietProgress prop.
 */
function seedAndLoad(completedIds: MilestoneId[], startDate = '2025-01-01'): DietProgress {
  const progress = buildProgress(completedIds, startDate);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  return JSON.parse(localStorage.getItem(STORAGE_KEY)!) as DietProgress;
}

/** Minimal required props for ReminderModal that don't affect the checkin tab. */
const BASE_PROPS = {
  email: 'test@example.com',
  patientName: 'Alice',
  followUpItems: ['Fasting lipid panel'],
  doctorName: 'Dr. Smith',
  reportDate: '2025-03-01',
  onClose: vi.fn(),
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('ReminderModal — Weekly Check-in tab', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    BASE_PROPS.onClose = vi.fn();
  });

  it('renders the Weekly Check-in tab by default', () => {
    const dietProgress = seedAndLoad([]);
    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);
    // The tab is active by default (data-testid from Dashboard.tsx)
    expect(screen.getByTestId('tab-weekly-checkin')).toBeTruthy();
  });

  it('shows 0/4 and the first milestone as next when no milestones are done', () => {
    const dietProgress = seedAndLoad([]);
    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    // Progress bar: width should be 0%
    // The bar element has the inline width style (Dashboard.tsx line 1142)
    const bar = document.querySelector('[style*="width: 0%"]');
    expect(bar).not.toBeNull();

    // Count label e.g. "0/4"
    expect(screen.getByText('0/4')).toBeTruthy();

    // Next milestone label
    expect(screen.getByText(/Week 1/)).toBeTruthy();
    expect(screen.getByText(/First steps & initial adjustment/)).toBeTruthy();
  });

  it('shows 50% bar, 2/4, and the third milestone as next when two are done', () => {
    const dietProgress = seedAndLoad(['week1', 'weeks2to4']);
    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    const bar = document.querySelector('[style*="width: 50%"]');
    expect(bar).not.toBeNull();

    expect(screen.getByText('2/4')).toBeTruthy();

    expect(screen.getByText(/Months 2–3/)).toBeTruthy();
    expect(screen.getByText(/Follow-up blood tests scheduled/)).toBeTruthy();
  });

  it('shows 75% bar, 3/4, and the last milestone as next when three are done', () => {
    const dietProgress = seedAndLoad(['week1', 'weeks2to4', 'months2to3']);
    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    const bar = document.querySelector('[style*="width: 75%"]');
    expect(bar).not.toBeNull();

    expect(screen.getByText('3/4')).toBeTruthy();
    expect(screen.getByText(/6\+ Months/)).toBeTruthy();
  });

  it('shows 100% bar, 4/4, and "All milestones complete" when all are done', () => {
    const dietProgress = seedAndLoad(['week1', 'weeks2to4', 'months2to3', 'longTerm']);
    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    const bar = document.querySelector('[style*="width: 100%"]');
    expect(bar).not.toBeNull();

    expect(screen.getByText('4/4')).toBeTruthy();
    expect(screen.getByText(/All milestones complete/)).toBeTruthy();

    // "Next:" label must NOT appear
    expect(screen.queryByText(/^Next:/)).toBeNull();
  });

  it('POSTs a payload matching the displayed values when 2/4 milestones are done', async () => {
    const startDate = '2025-01-01';
    const dietProgress = seedAndLoad(['week1', 'weeks2to4'], startDate);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ message: 'ok' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    // Confirm display values before sending
    expect(screen.getByText('2/4')).toBeTruthy();
    expect(document.querySelector('[style*="width: 50%"]')).not.toBeNull();
    expect(screen.getByText(/Months 2–3/)).toBeTruthy();

    // Click Send
    fireEvent.click(screen.getByTestId('button-send-checkin'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/weekly-checkin');
    expect(options.method).toBe('POST');

    const body = JSON.parse(options.body as string) as Record<string, unknown>;

    // completedCount in payload must equal what was displayed
    expect(body.completedCount).toBe(2);
    expect(body.totalMilestones).toBe(4);
    expect(body.email).toBe('test@example.com');
    expect(body.patientName).toBe('Alice');
    expect(body.startDate).toBe(startDate);

    // nextMilestone must match what the UI labelled as "Next:"
    const next = body.nextMilestone as { label: string; sublabel: string; icon: string };
    expect(next.label).toBe('Months 2–3');
    expect(next.sublabel).toBe('Follow-up blood tests scheduled');
    expect(next.icon).toBe('🔬');

    // completedMilestones list must contain exactly the two done milestones
    const done = body.completedMilestones as Array<{ label: string }>;
    expect(done).toHaveLength(2);
    expect(done.map((d: { label: string }) => d.label)).toEqual(['Week 1', 'Weeks 2–4']);
  });

  it('POSTs null for nextMilestone and all four milestones when everything is complete', async () => {
    const dietProgress = seedAndLoad(['week1', 'weeks2to4', 'months2to3', 'longTerm']);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ message: 'ok' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('button-send-checkin'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(options.body as string) as Record<string, unknown>;

    expect(body.completedCount).toBe(4);
    expect(body.nextMilestone).toBeNull();

    const done = body.completedMilestones as Array<{ label: string }>;
    expect(done).toHaveLength(4);
  });

  it('shows the friendly message when the server reports EMAIL_SERVICE_UNAVAILABLE', async () => {
    const dietProgress = seedAndLoad(['week1']);

    // Simulate the server response when RESEND_API_KEY is absent:
    // HTTP 503 with { code: "EMAIL_SERVICE_UNAVAILABLE" }
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: () => Promise.resolve({ error: 'Email service not configured', code: 'EMAIL_SERVICE_UNAVAILABLE' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);
    fireEvent.click(screen.getByTestId('button-send-checkin'));

    await waitFor(() => {
      expect(screen.getByText('Email sending is not available right now.')).toBeTruthy();
    });
    // The raw server error string must NOT be shown
    expect(screen.queryByText('Email service not configured')).toBeNull();
  });

  it('shows the server error string for other failures (no EMAIL_SERVICE_UNAVAILABLE code)', async () => {
    const dietProgress = seedAndLoad(['week1']);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ error: 'SMTP connection refused' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);
    fireEvent.click(screen.getByTestId('button-send-checkin'));

    await waitFor(() => {
      expect(screen.getByText('SMTP connection refused')).toBeTruthy();
    });
  });

  it('shows "Something went wrong" and re-enables the Send button when fetch rejects (network outage)', async () => {
    const dietProgress = seedAndLoad(['week1']);

    // fetch rejects entirely — simulates offline / DNS failure
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    const sendBtn = screen.getByTestId('button-send-checkin') as HTMLButtonElement;
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByText('Something went wrong. Please try again.')).toBeTruthy();
    });

    // Sending state must be cleared so the patient can retry
    expect(sendBtn.disabled).toBe(false);
  });
});

// ─── Follow-up Tests tab ──────────────────────────────────────────────────────

describe('ReminderModal — Follow-up Tests tab', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    BASE_PROPS.onClose = vi.fn();
  });

  it('renders the Follow-up Tests tab when clicked', () => {
    const dietProgress = seedAndLoad([]);
    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));

    expect(screen.getByTestId('button-send-reminder')).toBeTruthy();
  });

  it('displays the followUpItems passed as props', () => {
    const dietProgress = seedAndLoad([]);
    const items = ['Fasting lipid panel', 'HbA1c', 'Serum creatinine'];
    render(<ReminderModal {...BASE_PROPS} followUpItems={items} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));

    expect(screen.getByText('Fasting lipid panel')).toBeTruthy();
    expect(screen.getByText('HbA1c')).toBeTruthy();
    expect(screen.getByText('Serum creatinine')).toBeTruthy();
  });

  it('POSTs to /api/followup-reminder with all required fields matching props', async () => {
    const dietProgress = seedAndLoad([]);
    const items = ['Fasting lipid panel', 'HbA1c', 'Serum creatinine'];
    const props = {
      ...BASE_PROPS,
      patientName: 'Bob',
      doctorName: 'Dr. Patel',
      reportDate: '2025-06-15',
      followUpItems: items,
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ message: 'ok' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...props} dietProgress={dietProgress} />);

    // Switch to Follow-up Tests tab
    fireEvent.click(screen.getByTestId('tab-followup-reminder'));

    // Click Send
    fireEvent.click(screen.getByTestId('button-send-reminder'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/followup-reminder');
    expect(options.method).toBe('POST');

    const body = JSON.parse(options.body as string) as Record<string, unknown>;

    expect(body.email).toBe(props.email);
    expect(body.patientName).toBe('Bob');
    expect(body.doctorName).toBe('Dr. Patel');
    expect(body.reportDate).toBe('2025-06-15');
    expect(body.followUpItems).toEqual(items);
  });

  it('sends exactly the followUpItems from props — no extras, no missing', async () => {
    const dietProgress = seedAndLoad([]);
    const items = ['Complete blood count', 'Thyroid profile', 'Vitamin D', 'Iron studies'];
    const props = { ...BASE_PROPS, followUpItems: items };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ message: 'ok' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...props} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));
    fireEvent.click(screen.getByTestId('button-send-reminder'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(options.body as string) as Record<string, unknown>;

    expect(Array.isArray(body.followUpItems)).toBe(true);
    expect(body.followUpItems).toHaveLength(items.length);
    expect(body.followUpItems).toEqual(items);
  });

  it('uses the email field value as the recipient — default matches the email prop', async () => {
    const dietProgress = seedAndLoad([]);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ message: 'ok' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));
    fireEvent.click(screen.getByTestId('button-send-reminder'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(options.body as string) as Record<string, unknown>;

    // The recipientEmail state is initialised from the email prop
    expect(body.email).toBe(BASE_PROPS.email);
  });

  it('shows the friendly message when the server reports EMAIL_SERVICE_UNAVAILABLE', async () => {
    const dietProgress = seedAndLoad([]);
    const items = ['Fasting lipid panel', 'HbA1c'];
    const props = { ...BASE_PROPS, followUpItems: items };

    // Simulate the server response when no email service is configured:
    // HTTP 503 with { code: "EMAIL_SERVICE_UNAVAILABLE" }
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: () => Promise.resolve({ error: 'Email service not configured', code: 'EMAIL_SERVICE_UNAVAILABLE' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...props} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));
    fireEvent.click(screen.getByTestId('button-send-reminder'));

    await waitFor(() => {
      expect(screen.getByText('Email sending is not available right now.')).toBeTruthy();
    });
    // The raw server error string must NOT be shown
    expect(screen.queryByText('Email service not configured')).toBeNull();

    // fetch must still have been called with the correct URL and payload
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/followup-reminder');
    expect(options.method).toBe('POST');
    const body = JSON.parse(options.body as string) as Record<string, unknown>;
    expect(body.email).toBe(BASE_PROPS.email);
    expect(body.patientName).toBe(BASE_PROPS.patientName);
    expect(body.doctorName).toBe(BASE_PROPS.doctorName);
    expect(body.reportDate).toBe(BASE_PROPS.reportDate);
    expect(body.followUpItems).toEqual(items);
  });

  it('sends the newly typed email — not the original prop — when the address is edited', async () => {
    const dietProgress = seedAndLoad([]);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ message: 'ok' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));

    // Patient edits the pre-filled address
    const emailInput = screen.getByTestId('input-reminder-email') as HTMLInputElement;
    expect(emailInput.value).toBe(BASE_PROPS.email); // pre-filled from prop
    fireEvent.change(emailInput, { target: { value: 'new-address@example.org' } });
    expect(emailInput.value).toBe('new-address@example.org');

    fireEvent.click(screen.getByTestId('button-send-reminder'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/followup-reminder');
    const body = JSON.parse(options.body as string) as Record<string, unknown>;

    // The POST must carry the edited address, not the original prop
    expect(body.email).toBe('new-address@example.org');
    expect(body.email).not.toBe(BASE_PROPS.email);
  });

  it('does NOT call /api/followup-reminder when the email field is cleared', async () => {
    const dietProgress = seedAndLoad([]);

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));

    // Clear the email input
    const emailInput = screen.getByTestId('input-reminder-email');
    fireEvent.change(emailInput, { target: { value: '' } });

    fireEvent.click(screen.getByTestId('button-send-reminder'));

    // fetch should NOT have been called — validation guard fires first
    expect(fetchMock).not.toHaveBeenCalled();

    // An inline error message should be visible
    expect(screen.getByText('Email is required')).toBeTruthy();
  });

  it('shows "Something went wrong" and re-enables the Send button when fetch rejects (network outage)', async () => {
    const dietProgress = seedAndLoad([]);

    // fetch rejects entirely — simulates offline / DNS failure
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    render(<ReminderModal {...BASE_PROPS} dietProgress={dietProgress} />);

    fireEvent.click(screen.getByTestId('tab-followup-reminder'));

    const sendBtn = screen.getByTestId('button-send-reminder') as HTMLButtonElement;
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByText('Something went wrong. Please try again.')).toBeTruthy();
    });

    // Sending state must be cleared so the patient can retry
    expect(sendBtn.disabled).toBe(false);
  });
});
