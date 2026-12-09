// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ReportVisualisations } from '../PanelRenderer';
import type { Finding } from '../../LandingPage';
import cbcRealFindings from './fixtures/real-cbc-tata1mg.json';
import ctChestRealFindings from './fixtures/real-ct-chest.json';
import urineRealFindings from './fixtures/real-urine-microscopy.json';
import cbcLipidScannedFindings from './fixtures/real-cbc-lipid-scanned.json';

const noop = () => null;

/**
 * Smoke tests against *actual* AI-extracted findings pulled live through
 * /api/analyze — not hand-written fixtures. See task #205. Two fixtures came
 * from real uploaded reports on disk (a Tata 1mg CBC/liver/infectious-panel
 * report and a CT Chest radiology report); the urine fixture is real AI
 * output too, run against a realistic urine-routine report text authored for
 * this test (no archived real urine report was available in this project).
 * Fixtures were captured once and committed; this test does not re-hit the
 * network.
 *
 * Each assertion below checks that a *specific panel* claims its expected
 * marker(s) — not just that the finding's label appears somewhere on the
 * page, which would also pass if everything fell through to "Other results".
 */
describe('Universal Visualisation System against real uploaded-report output', () => {
  it('routes the real CBC/liver/infectious-panel report to its correct panels — white cells composition, platelets, liver, and the negative-screen categorical cards', () => {
    const findings = cbcRealFindings as Finding[];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);

    // White blood cell differential -> composition panel, with every real
    // percentage member visible inside that specific panel card (PanelCard
    // renders <h3>{title}</h3> as a direct child of the card's own root div,
    // so heading.closest('div') IS the card — do not step to .parentElement,
    // which would escape back out to the shared page container and defeat
    // the whole point of scoping).
    const wbcPanel = screen.getByText('Your white blood cells').closest('div')!;
    for (const label of ['Neutrophils', 'Lymphocytes', 'Monocytes', 'Eosinophils', 'Basophils']) {
      expect(within(wbcPanel).getByText(new RegExp(label, 'i'))).toBeInTheDocument();
    }
    // And confirm those members are NOT also duplicated into "Other results"
    // (i.e. they were actually claimed by this panel, not just present twice).
    const otherResultsPanel = screen.getByText(/other results/i).closest('div')!;
    expect(within(otherResultsPanel).queryByText(/^Neutrophils/i)).not.toBeInTheDocument();

    // Platelet count -> its own morphology panel.
    expect(screen.getByText('Your platelets')).toBeInTheDocument();

    // AST/ALT (real parameter names "Aspartate Transaminase (SGOT/AST)" /
    // "Alanine Transaminase (SGPT/ALT)") -> liver range_scalar panel, and
    // not duplicated into "Other results".
    const liverPanel = screen.getByText('Your liver').closest('div')!;
    expect(within(liverPanel).getByText(/aspartate transaminase/i)).toBeInTheDocument();
    expect(within(liverPanel).getByText(/alanine transaminase/i)).toBeInTheDocument();
    expect(within(otherResultsPanel).queryByText(/aspartate transaminase/i)).not.toBeInTheDocument();

    // Dengue/malaria negative screens have no numeric shape at all -> each
    // gets its own categorical card with a plain-language headline, not a
    // fabricated chart.
    expect(screen.getByText('Dengue antigen test is negative')).toBeInTheDocument();
    expect(screen.getAllByText('No malaria antigen detected').length).toBeGreaterThan(0);

    // The AI extraction prompt now explicitly calls out MCV/MCH/MCHC/RDW as
    // their own findings (task #210), so this real report's red-cell indices
    // correctly claim the dedicated morphology panel instead of falling
    // through to "Other results". Hemoglobin/Hematocrit/MCHC are optional
    // members of the same panel and are pulled in alongside MCV/MCH/RDW too.
    const redCellsPanel = screen.getByText('What your red blood cells look like').closest('div')!;
    for (const label of ['Mean Corpuscular Volume', 'Red Cell Distribution Width', '^Hemoglobin$', 'Hematocrit']) {
      expect(within(redCellsPanel).getByText(new RegExp(label, 'i'))).toBeInTheDocument();
    }
    // MCH and MCHC both match "Mean Corpuscular Hemoglobin" as a substring —
    // check them via getAllByText so both being present is a pass, not a
    // "multiple elements found" failure.
    expect(within(redCellsPanel).getAllByText(/mean corpuscular hemoglobin/i).length).toBe(2);
    expect(within(otherResultsPanel).queryByText(/mean corpuscular volume/i)).not.toBeInTheDocument();
    expect(within(otherResultsPanel).queryByText(/^Hemoglobin/i)).not.toBeInTheDocument();
  });

  it('routes the real CT Chest report findings to categorical cards and the anatomy overlay, without fabricating numeric charts', () => {
    const findings = ctChestRealFindings as Finding[];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);

    // Every descriptive imaging finding gets its own plain-language card.
    expect(screen.getByText('A suspicious growth found in the right upper lung')).toBeInTheDocument();
    expect(screen.getByText('Mediastinal lymph nodes slightly larger than normal')).toBeInTheDocument();
    expect(screen.getByText('No fluid around the lungs')).toBeInTheDocument();
    expect(screen.getByText('No collapsed lung detected')).toBeInTheDocument();
    expect(screen.getByText('Liver looks normal')).toBeInTheDocument();
    expect(screen.getByText('Adrenal glands appear normal')).toBeInTheDocument();

    // Locatable findings ("right upper lobe", "liver") also drive the
    // anatomy overlay.
    expect(screen.getByText(/where this shows up on the body/i)).toBeInTheDocument();

    // "2.1 cm malignant-appearing nodule" is a descriptive sentence, not a
    // bare number — it must not be misread as a range_scalar value plotted
    // against "No focal pulmonary nodules".
    expect(screen.queryByText(/no focal pulmonary nodules/i)).not.toBeInTheDocument();

    // Direct no-fabrication guard: every real finding in this report is
    // descriptive, so no RangeGaugeBar (the range_scalar value-vs-band gauge,
    // identifiable by its distinctive "Normal range ... to ..." aria-label)
    // should exist anywhere on the page — the anatomy overlay picture also
    // has role="img" so that role alone isn't a safe selector here.
    expect(screen.queryAllByRole('img', { name: /normal range/i })).toHaveLength(0);
    // None of the numeric-shape panel titles from the registry should appear.
    for (const numericPanelTitle of ['Your thyroid', 'Your kidneys', 'Your liver', 'Your cholesterol balance']) {
      expect(screen.queryByText(numericPanelTitle)).not.toBeInTheDocument();
    }
  });

  it('routes the real urine microscopy findings (pus cells, epithelial cells, RBC, crystals) into the density_count urine panel, with its diagram disclosure note', () => {
    const findings = urineRealFindings as Finding[];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);

    const urinePanel = screen.getByText('What was seen in your urine sample').closest('div')!;
    // Pus Cells ("12-15 /hpf"), Epithelial Cells ("2-4 /hpf") and RBC (Urine)
    // ("1-2 /hpf") all parse a leading number, so the density_count shape
    // claims and draws all three.
    for (const label of ['Pus Cells', 'Epithelial Cells', 'RBC (Urine)']) {
      const matches = within(urinePanel).queryAllByText(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
      expect(matches.length, `"${label}" should be claimed by the urine panel`).toBeGreaterThan(0);
    }
    // The density_count shape always appends this fixed disclaimer, since a
    // dot-field diagram is a visualisation of the reported count, not a
    // picture of the actual sample.
    expect(within(urinePanel).getByText(/not an image of your actual sample/i)).toBeInTheDocument();

    // Uric Acid Crystals ("Occasional") and Triple Phosphate Crystals ("Nil")
    // have no parseable number at all, so the panel-claiming logic correctly
    // excludes them from the density_count panel — they must not vanish, and
    // must not be silently mis-plotted as a fabricated dot count either; they
    // surface as their own categorical cards instead.
    expect(within(urinePanel).queryByText(/uric acid crystals/i)).not.toBeInTheDocument();
    expect(within(urinePanel).queryByText(/triple phosphate crystals/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/occasional uric acid crystals found/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/no triple phosphate crystals detected/i).length).toBeGreaterThan(0);

    // None of the numerically-claimed members should be duplicated into
    // "Other results" — confirming they were actually claimed by the urine
    // panel, not merely also mentioned there.
    const otherResultsPanel = screen.getByText(/other results/i).closest('div')!;
    expect(within(otherResultsPanel).queryByText(/^Pus Cells/i)).not.toBeInTheDocument();

    // Colour/appearance/pH/specific gravity/protein/glucose are not part of
    // the density_count marker set — they must still surface, not vanish,
    // via categorical cards or the plain numeric fallback.
    expect(screen.getByText(/your urine appears pale yellow/i)).toBeInTheDocument();
    expect(screen.getByText(/no protein detected in urine/i)).toBeInTheDocument();

    // Bacteria has no registry slot either — same requirement.
    expect(screen.getByText(/a small number of bacteria present/i)).toBeInTheDocument();
  });

  // Task #212: a synthesized CBC + lipid panel report, photographed and run
  // through the real client-side Tesseract OCR path (ocrExtractor.ts) and
  // then POST /api/analyze with isImageBased: true — captured once and
  // committed like the fixtures above. The OCR pass itself corrupted several
  // reference ranges (e.g. "4.5 - 5.5" -> "45-55", "fL" -> "nN"), which the AI
  // reconstruction correctly repaired; every numeric value below is asserted
  // against the original, un-photographed source values.
  it('routes a real OCR-photographed CBC/lipid report to the correct numeric panels with no digit corruption', () => {
    const findings = cbcLipidScannedFindings as Finding[];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);

    const redCellsPanel = screen.getByText('What your red blood cells look like').closest('div')!;
    for (const label of ['^Hemoglobin$', 'Hematocrit', '^MCV$', '^MCH$', '^MCHC$', '^RDW-CV$']) {
      expect(within(redCellsPanel).getByText(new RegExp(label, 'i'))).toBeInTheDocument();
    }

    // Platelet count ("165,000 /cumm") is the regression case: a comma-
    // grouped thousands value must render in full, not truncate to "165" (the
    // digit run before the first comma) the way the un-fixed parser did.
    const plateletsPanel = screen.getByText('Your platelets').closest('div')!;
    expect(within(plateletsPanel).getByText(/165,?000/)).toBeInTheDocument();
    expect(within(plateletsPanel).queryByText(/^165\s*(cumm)?$/)).not.toBeInTheDocument();

    // LDL vs HDL claims the ratio_pair panel with their real values — not the
    // "Cholesterol/HDL Ratio" row, which must NOT overwrite the plain HDL
    // reading (deriveMarkers.ts's HDL alias explicitly excludes "ratio").
    const lipidPanel = screen.getByText('Your cholesterol balance').closest('div')!;
    expect(within(lipidPanel).getByText(/162/)).toBeInTheDocument(); // LDL
    expect(within(lipidPanel).getByText(/^38/)).toBeInTheDocument(); // HDL

    // Total Cholesterol, Triglycerides and VLDL now have their own dedicated
    // lipid_extended panel slot (Task #207) — they must surface there,
    // alongside the LDL/HDL panel, rather than in "Other results".
    const lipidExtendedPanel = screen.getByText('Your other lipid markers').closest('div')!;
    expect(within(lipidExtendedPanel).getByText(/^Total Cholesterol/i)).toBeInTheDocument();
    expect(within(lipidExtendedPanel).getByText(/228/)).toBeInTheDocument();
    expect(within(lipidExtendedPanel).getByText(/^Triglycerides/i)).toBeInTheDocument();
    expect(within(lipidExtendedPanel).getByText(/178/)).toBeInTheDocument();
    expect(within(lipidExtendedPanel).getByText(/^VLDL Cholesterol/i)).toBeInTheDocument();
    expect(within(lipidExtendedPanel).getByText(/35\.6/)).toBeInTheDocument();

    // The Cholesterol/HDL Ratio now has its own dedicated panel slot
    // (Task #237) — it must surface there, not in "Other results".
    const ratioPanel = screen.getByText('Your cholesterol/HDL ratio').closest('div')!;
    expect(within(ratioPanel).getByText(/^Cholesterol\/HDL Ratio/i)).toBeInTheDocument();
    expect(within(ratioPanel).getByText(/^6(\.0)?/)).toBeInTheDocument();

    const otherResultsPanel = screen.getByText(/other results/i).closest('div')!;
    expect(within(otherResultsPanel).queryByText(/^Cholesterol\/HDL Ratio/i)).not.toBeInTheDocument();

    // WBC Count ("11,200 cells/cumm" vs range "4,000 - 11,000") is the same
    // comma-truncation regression on both the value and the reference range —
    // asserting the full number guards against the range collapsing to
    // "0 - 11" the way the un-fixed range regex did.
    expect(within(otherResultsPanel).getByText(/11,?200/)).toBeInTheDocument();
    expect(within(otherResultsPanel).queryByText(/^11\s*(cells|cumm)?$/)).not.toBeInTheDocument();
  });
});
