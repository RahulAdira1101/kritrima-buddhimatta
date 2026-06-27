import { AnalysisResults, Finding } from '../components/LandingPage';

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
}

export async function saveHealthReport(
  fileName: string,
  fileType: string,
  fileUrl: string,
  analysisData: AnalysisResults,
  userData?: UserRegistrationData
): Promise<{ success: boolean; reportId?: string; error?: string }> {
  try {
    const response = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, fileType, fileUrl, analysisData, userData }),
    });

    if (!response.ok) {
      const data = await response.json();
      return { success: false, error: data.error || 'Failed to save report' };
    }

    const data = await response.json();
    return { success: true, reportId: data.reportId };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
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
