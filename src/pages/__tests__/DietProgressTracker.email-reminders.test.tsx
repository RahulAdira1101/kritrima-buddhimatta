// @vitest-environment jsdom
/**
 * Frontend tests: DietProgressTracker — email-reminder toggle after cache clear
 *
 * Scenario: a patient clears their browser cache (localStorage is empty).
 * The toggle must restore its state from the server, not from a missing
 * localStorage entry.
 *
 *  1. Toggle is OFF  when server returns email_reminders_enabled: false
 *  2. Toggle is ON   when server returns email_reminders_enabled: true
 *  3. Toggle starts in its default ON state while the server fetch is
 *     in-flight (no flash of incorrect state), then updates to OFF once
 *     the response arrives
 *  4. Toggle remains ON when the server request fails (network error)
 *  5. PATCH is called with enabled: false when the patient clicks the toggle
 *     to opt out; toggle switches to OFF on success
 *  6. PATCH is called with enabled: true when the patient clicks the toggle
 *     to opt back in; toggle switches to ON on success
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { DietProgressTracker } from "../Dashboard";
import type { Finding } from "../../components/LandingPage";

// ── Shared constants ──────────────────────────────────────────────────────────

const PATIENT_EMAIL = "patient@example.com";

const ABNORMAL_FINDINGS: Finding[] = [
  {
    id: "f1",
    parameter: "LDL Cholesterol",
    value: "180 mg/dL",
    normalRange: "< 100 mg/dL",
    status: "warning",
    explanation: "LDL is elevated.",
    precautions: [],
    diet: [],
    risks: [],
    futureAnalysis: "",
  },
];

// ── fetch helpers ─────────────────────────────────────────────────────────────

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  );
}

function jsonErr(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  );
}

/**
 * Stub fetch so that:
 *  - /api/diet-charts/email-reminders GET  → emailRemindersResponse
 *  - /api/diet-progress                GET  → 404 (no stored progress)
 *  - anything else                          → 200 {}
 */
function stubFetch(emailRemindersResponse: () => Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, options?: RequestInit) => {
      const urlStr = String(url);
      if (
        urlStr.includes("/api/diet-charts/email-reminders") &&
        (!options || !options.method || options.method === "GET")
      ) {
        return emailRemindersResponse();
      }
      if (urlStr.includes("/api/diet-progress")) {
        return jsonErr(404, { error: "No progress record found" });
      }
      return jsonOk({});
    })
  );
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  // Simulate a cleared cache: localStorage is empty
  vi.stubGlobal("localStorage", {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

// ── Helper: render and wait for mount fetches to settle ───────────────────────

async function renderTracker() {
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <DietProgressTracker
        email={PATIENT_EMAIL}
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
      />
    );
  });
  return result!;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("DietProgressTracker — email reminder toggle restores state from server after cache clear", () => {

  // ── 1. Toggle is OFF when server returns false ────────────────────────────
  it("renders the toggle as OFF when the server returns email_reminders_enabled: false", async () => {
    stubFetch(() => jsonOk({ email_reminders_enabled: false }));

    await renderTracker();

    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });
  });

  // ── 2. Toggle is ON when server returns true ──────────────────────────────
  it("renders the toggle as ON when the server returns email_reminders_enabled: true", async () => {
    stubFetch(() => jsonOk({ email_reminders_enabled: true }));

    await renderTracker();

    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });
  });

  // ── 3. Toggle starts ON (default) while fetch is in-flight, then flips ───
  it("shows ON by default during the fetch and switches to OFF once the response arrives", async () => {
    let resolveServerResponse!: (r: Response) => void;
    const pendingFetch = new Promise<Response>((resolve) => {
      resolveServerResponse = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).includes("/api/diet-charts/email-reminders")) {
          return pendingFetch;
        }
        return jsonErr(404, {});
      })
    );

    await renderTracker();

    // Before fetch resolves the toggle should be in its default ON state
    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    expect(toggle).toHaveAttribute("aria-checked", "true");

    // Now resolve the fetch with opted-out preference
    await act(async () => {
      resolveServerResponse(
        new Response(JSON.stringify({ email_reminders_enabled: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    });

    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });
  });

  // ── 4. Toggle stays ON when the server request fails (network error) ──────
  it("keeps the toggle ON when the server fetch throws a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).includes("/api/diet-charts/email-reminders")) {
          return Promise.reject(new Error("Network error"));
        }
        return jsonErr(404, {});
      })
    );

    await renderTracker();

    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    // Give the rejected promise time to resolve and the effect to run
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });
  });

  // ── 5. Clicking toggle to opt out calls PATCH and switches to OFF ─────────
  it("calls PATCH with enabled: false and switches the toggle to OFF when the patient clicks to opt out", async () => {
    // Server reports opted-in initially
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/diet-charts/email-reminders")) {
        if (options?.method === "PATCH") {
          return jsonOk({ updated: 1, email_reminders_enabled: false });
        }
        return jsonOk({ email_reminders_enabled: true });
      }
      return jsonErr(404, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderTracker();

    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });

    // Patient clicks the toggle to opt out
    await act(async () => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });

    // Confirm PATCH was called with the correct payload
    const patchCall = fetchMock.mock.calls.find(
      ([url, opts]: [string, RequestInit?]) =>
        String(url).includes("/api/diet-charts/email-reminders") &&
        opts?.method === "PATCH"
    );
    expect(patchCall).toBeDefined();
    const body = JSON.parse(patchCall![1]!.body as string);
    expect(body.enabled).toBe(false);
    expect(body.email).toBe(PATIENT_EMAIL);
  });

  // ── 6. Clicking toggle to opt back in calls PATCH and switches to ON ──────
  it("calls PATCH with enabled: true and switches the toggle to ON when the patient opts back in", async () => {
    // Server reports opted-out initially
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/diet-charts/email-reminders")) {
        if (options?.method === "PATCH") {
          return jsonOk({ updated: 1, email_reminders_enabled: true });
        }
        return jsonOk({ email_reminders_enabled: false });
      }
      return jsonErr(404, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderTracker();

    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });

    // Patient clicks the toggle to opt back in
    await act(async () => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });

    const patchCall = fetchMock.mock.calls.find(
      ([url, opts]: [string, RequestInit?]) =>
        String(url).includes("/api/diet-charts/email-reminders") &&
        opts?.method === "PATCH"
    );
    expect(patchCall).toBeDefined();
    const body = JSON.parse(patchCall![1]!.body as string);
    expect(body.enabled).toBe(true);
    expect(body.email).toBe(PATIENT_EMAIL);
  });

  // ── 7. PATCH failure (5xx) rolls the toggle back and shows a toast ────────
  it("reverts the toggle to its original state and shows a toast when PATCH returns a non-ok response", async () => {
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/diet-charts/email-reminders")) {
        if (options?.method === "PATCH") {
          return jsonErr(500, { error: "internal" });
        }
        return jsonOk({ email_reminders_enabled: true });
      }
      return jsonErr(404, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderTracker();

    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });

    // Patient clicks to opt out, but the server fails
    await act(async () => {
      fireEvent.click(toggle);
    });

    // Toggle must roll back to its original ON state
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });

    // A toast informs the patient the update did not save
    expect(await screen.findByTestId("reminder-toast")).toBeInTheDocument();
  });

  // ── 8. PATCH network error rolls the toggle back and shows a toast ────────
  it("reverts the toggle and shows a toast when PATCH throws a network error", async () => {
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/diet-charts/email-reminders")) {
        if (options?.method === "PATCH") {
          return Promise.reject(new Error("Network error"));
        }
        return jsonOk({ email_reminders_enabled: false });
      }
      return jsonErr(404, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderTracker();

    const toggle = await screen.findByTestId("button-toggle-email-reminders");
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });

    // Patient clicks to opt back in, but the network fails
    await act(async () => {
      fireEvent.click(toggle);
    });

    // Toggle must roll back to its original OFF state
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });

    expect(await screen.findByTestId("reminder-toast")).toBeInTheDocument();
  });
});
