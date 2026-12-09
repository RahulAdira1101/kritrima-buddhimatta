import { privacyFetch as fetch } from '../privacy/client';

export interface PatientProfileSummary {
  id: number;
  displayName: string;
  relationship: string;
  approxAge: number | null;
  /** Normalized sex: 'male', 'female', or null (unspecified/unknown). */
  sex: 'male' | 'female' | null;
  isPrimary: boolean;
  isActive: boolean;
  hasMixedNames: boolean;
}

export interface ProfilesResponse {
  activeProfileId: number | null;
  unassignedCount: number;
  profiles: PatientProfileSummary[];
}

export async function getProfiles(): Promise<ProfilesResponse | null> {
  try {
    const res = await fetch('/api/profiles');
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function createProfile(
  displayName: string,
  relationship: string,
  approxAge?: number | null,
  attachReportId?: string,
  sex?: 'male' | 'female' | null,
): Promise<{ success: boolean; id?: number; error?: string }> {
  try {
    const res = await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName, relationship, approxAge, attachReportId, sex: sex ?? null }),
    });
    const data = await res.json();
    if (!res.ok) return { success: false, error: data.error || 'Failed to create profile' };
    return { success: true, id: data.id };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export interface ProfilePatch {
  sex?: 'male' | 'female' | null;
  displayName?: string;
  relationship?: string;
  approxAge?: number | null;
}

/** Update one or more fields on an existing profile. */
export async function updateProfile(
  profileId: number,
  patch: ProfilePatch,
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/profiles/${profileId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) return { success: false, error: data.error || 'Failed to update profile' };
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/** @deprecated Use updateProfile({ sex }) instead. */
export async function updateProfileSex(
  profileId: number,
  sex: 'male' | 'female' | null,
): Promise<{ success: boolean; error?: string }> {
  return updateProfile(profileId, { sex });
}

export async function switchActiveProfile(profileId: number): Promise<boolean> {
  try {
    const res = await fetch('/api/profiles/active', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function dismissMixedWarning(profileId: number): Promise<boolean> {
  try {
    const res = await fetch(`/api/profiles/${profileId}/dismiss-mixed-warning`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export interface UnassignedReport {
  id: string;
  patientName: string | null;
  patientAge: string | null;
  reportType: string;
  createdAt: string;
  identityReview: { confidence: string; reasons: string[]; matchedProfileId: number | null } | null;
}

export async function getUnassignedReports(): Promise<UnassignedReport[]> {
  try {
    const res = await fetch('/api/profiles/unassigned-reports');
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

export async function assignReportToProfile(reportId: string, profileId: number): Promise<boolean> {
  try {
    const res = await fetch(`/api/reports/${reportId}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
