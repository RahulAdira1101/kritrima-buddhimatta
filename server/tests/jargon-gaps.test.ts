/**
 * Confirms the suffix-based heuristic in trackJargonGaps() reliably flags
 * real medical jargon that isn't in the glossary, while leaving glossary
 * terms and ordinary English words alone.  Guards against a future change
 * to MEDICAL_SUFFIXES / IGNORED_WORDS silently breaking detection.
 */

import { describe, it, expect, beforeEach } from "vitest";

import {
  trackJargonGaps,
  getTopJargonGaps,
  getJargonGapTotal,
  clearJargonGaps,
} from "../findings/jargonGaps.js";

describe("trackJargonGaps", () => {
  beforeEach(() => {
    clearJargonGaps();
  });

  it("flags real unglossaried medical terms", () => {
    trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");
    trackJargonGaps("Impression: hematuria and nephrectomy history noted.");

    const gaps = getTopJargonGaps().map((g) => g.term);
    expect(gaps).toContain("osteomyelitis");
    expect(gaps).toContain("hematuria");
    expect(gaps).toContain("nephrectomy");
  });

  it("flags clinically relevant terms outside the original suffix list", () => {
    trackJargonGaps("MRI demonstrates syringomyelia of the cervical cord.");
    trackJargonGaps("CT reveals a large right-sided chylothorax.");

    const gaps = getTopJargonGaps().map((g) => g.term);
    expect(gaps).toContain("syringomyelia");
    expect(gaps).toContain("chylothorax");
  });

  it("does not flag terms already in the glossary", () => {
    // "myelopathy" and "hepatomegaly" both end in medical suffixes but are
    // already present in the glossary, so they must not be reported as gaps.
    trackJargonGaps("Impression consistent with myelopathy and hepatomegaly.");

    const gaps = getTopJargonGaps().map((g) => g.term);
    expect(gaps).not.toContain("myelopathy");
    expect(gaps).not.toContain("hepatomegaly");
  });

  it("does not flag common English words", () => {
    trackJargonGaps("Moderate bilateral findings, mild and severe changes noted.");

    expect(getJargonGapTotal()).toBe(0);
    expect(getTopJargonGaps()).toEqual([]);
  });

  it("flags multi-word jargon phrases", () => {
    trackJargonGaps("There is vertebral osteomyelitis with disc annuloplasty changes.");

    const gaps = getTopJargonGaps().map((g) => g.term);
    expect(gaps).toContain("vertebral osteomyelitis");
    expect(gaps).toContain("disc annuloplasty");
  });

  it("isolates accumulator state between runs via clearJargonGaps()", () => {
    trackJargonGaps("Findings consistent with osteomyelitis.");
    expect(getJargonGapTotal()).toBeGreaterThan(0);

    clearJargonGaps();

    expect(getJargonGapTotal()).toBe(0);
    expect(getTopJargonGaps()).toEqual([]);
  });

  it("accumulates counts across repeated findings for the same term", () => {
    trackJargonGaps("osteomyelitis noted");
    trackJargonGaps("osteomyelitis again noted");

    const entry = getTopJargonGaps().find((g) => g.term === "osteomyelitis");
    expect(entry).toBeDefined();
    expect(entry!.count).toBe(2);
  });
});
