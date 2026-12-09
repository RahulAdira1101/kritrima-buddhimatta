/**
 * Tests: extractStagingFromReport — real data only, never simulated.
 *
 * Confirms the deterministic Tier-0 extractor only ever surfaces a stage
 * that is actually stated in the source text, and never fires on
 * unrelated "stage"/"M<n>" usage. See attached_assets/CANCER-STAGING-SPEC.md.
 */
import { describe, it, expect } from 'vitest';
import { extractStagingFromReport } from '../extractStaging';

describe('extractStagingFromReport', () => {
  it('extracts a plain "Stage II" mention with its source sentence', () => {
    const text = 'Biopsy confirms invasive ductal carcinoma. Stage II disease is noted on imaging. Follow-up recommended.';
    const result = extractStagingFromReport(text);
    expect(result).not.toBeNull();
    expect(result!.stage).toBe('Stage II');
    expect(result!.sourceQuote).toContain('Stage II disease is noted on imaging.');
  });

  it('extracts a substaged mention like "Stage IIIA"', () => {
    const result = extractStagingFromReport('Final diagnosis: Stage IIIA squamous cell carcinoma.');
    expect(result!.stage).toBe('Stage IIIA');
  });

  it('extracts a TNM triplet even without a plain "Stage" mention', () => {
    const result = extractStagingFromReport('Pathologic staging: pT2, pN1, pM0.');
    expect(result).not.toBeNull();
    expect(result!.stage).toBeUndefined();
    expect(result!.tnm).toEqual({ t: 'pT2', n: 'pN1', m: 'pM0' });
  });

  it('extracts both a stage and a TNM triplet when both are present', () => {
    const result = extractStagingFromReport('Staging: T2 N1 M0 (Stage IIB) per AJCC 8th edition.');
    expect(result!.stage).toBe('Stage IIB');
    expect(result!.tnm).toEqual({ t: 'T2', n: 'N1', m: 'M0' });
  });

  it('returns null when there is no staging language at all', () => {
    const text = 'CBC shows mild anemia. Hemoglobin 10.2 g/dL, WBC 6.5. No malignancy noted.';
    expect(extractStagingFromReport(text)).toBeNull();
  });

  it('returns null for an empty or missing report text', () => {
    expect(extractStagingFromReport('')).toBeNull();
    expect(extractStagingFromReport(undefined as unknown as string)).toBeNull();
  });

  // ── False-positive guards (acceptance checklist item) ────────────────

  it('does not match "stage 1 of treatment" (a process stage, not a cancer stage)', () => {
    expect(extractStagingFromReport('This is stage 1 of treatment; stage 2 begins next month.')).toBeNull();
  });

  it('does not match a lone "M1" used as a document section number', () => {
    expect(extractStagingFromReport('Section M1: Patient history and prior visits.')).toBeNull();
  });

  it('does not match "stage" used as a generic English word without a numeral', () => {
    expect(extractStagingFromReport('The disease has reached an advanced stage of progression.')).toBeNull();
  });

  it('is deterministic — identical input always yields an identical result', () => {
    const text = 'Diagnosis: Stage IV metastatic disease, T4 N3 M1.';
    const first = extractStagingFromReport(text);
    const second = extractStagingFromReport(text);
    expect(first).toEqual(second);
  });
});
