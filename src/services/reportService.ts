import { AnalysisResults, Finding } from '../components/LandingPage';
import { privacyFetch as fetch } from '../privacy/client';

export type SeverityTag = 'optimal' | 'normal' | 'average' | 'below_line' | 'danger';

export interface HealthReport {
  id?: string;
  report_type: string;
  file_name: string;
  file_type: string;
  file_url?: string;
  analysis_data: AnalysisResults;
  report_date?: string;
  analysis_date?: string;
  lab_provider?: string;
  referred_by_doctor?: string;
  ai_accuracy_percentage?: number;
  key_insights?: string[];
  created_at?: string;
  updated_at?: string;
}

interface UserRegistrationData {
  firstName: string;
  lastName: string;
  email: string;
  language: string;
  password?: string;
}

/** Non-null only when the deterministic Patient Identity Guard couldn't
 * confidently place this report (see server/lib/identityMatch.ts) — the
 * caller should show IdentityMismatchDialog to resolve it. */
export interface IdentityReview {
  confidence: 'uncertain' | 'different_person';
  matchedProfileId: number | null;
  reasons: string[];
  extractedName: string | null;
}

/** Present when the server rejected the save with HTTP 402 because the
 * patient is out of free reports — the caller should show a "buy credits"
 * prompt (routed through the same purchase flow as other paywalls) rather
 * than a generic failure message. */
export interface InsufficientCredits {
  required: number;
  balance: number;
}

export async function saveHealthReport(
  fileName: string,
  fileType: string,
  fileUrl: string,
  analysisData: AnalysisResults,
  userData?: UserRegistrationData,
  reportId?: string
): Promise<{ success: boolean; reportId?: string; identityReview?: IdentityReview | null; error?: string; insufficientCredits?: InsufficientCredits }> {
  try {
    const response = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, fileType, fileUrl, analysisData, userData, reportId }),
    });

    if (!response.ok) {
      const data = await response.json();
      if (response.status === 402 && data.actionType === 'extra_report') {
        return { success: false, error: data.error || 'Failed to save report', insufficientCredits: { required: data.required, balance: data.balance } };
      }
      return { success: false, error: data.error || 'Failed to save report' };
    }

    const data = await response.json();
    return { success: true, reportId: data.reportId, identityReview: data.identityReview ?? null };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

interface QueuePendingArgs {
  fileName: string;
  fileType: string;
  fileUrl: string;
  extractedText: string;
  isImageBased: boolean;
  userData?: { firstName: string; lastName: string; email: string; language: string; password: string };
  reportId?: string;
}

/**
 * Used when analysis could not complete because an AI provider is
 * temporarily out of capacity. Creates the account/report immediately with
 * analysis queued in the background, so signup never waits on — or fails
 * because of — that outage.
 */
export async function queuePendingReport(
  args: QueuePendingArgs
): Promise<{ success: boolean; reportId?: string; error?: string; insufficientCredits?: InsufficientCredits }> {
  try {
    const response = await fetch('/api/reports/queue-pending', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 402 && data.actionType === 'extra_report') {
        return { success: false, error: data.error || 'Failed to save report', insufficientCredits: { required: data.required, balance: data.balance } };
      }
      return { success: false, error: data.error || 'Failed to save report' };
    }
    return { success: true, reportId: data.reportId };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export type ReportStatus = 'queued' | 'processing' | 'complete' | 'failed';

/** Polls the status of a queued/processing report. */
export async function getReportAnalysisStatus(
  reportId: string
): Promise<{ status: ReportStatus; analysisData?: AnalysisResults; message?: string; identityReview?: IdentityReview | null } | null> {
  try {
    const response = await fetch(`/api/reports/${reportId}/status`);
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

export async function getHealthReports(limit?: number): Promise<HealthReport[]> {
  try {
    const url = limit ? `/api/reports?limit=${limit}` : '/api/reports';
    const response = await fetch(url);
    if (!response.ok) return [];
    return response.json();
  } catch {
    return [];
  }
}

export async function getHealthReportById(reportId: string): Promise<HealthReport | null> {
  try {
    const response = await fetch(`/api/reports/${reportId}`);
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

export async function getReportFindings(_reportId: string): Promise<Finding[]> {
  return [];
}

export async function deleteHealthReport(reportId: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/reports/${reportId}`, { method: 'DELETE' });
    return response.ok;
  } catch {
    return false;
  }
}
