// @vitest-environment jsdom
// Smoke tests for the Universal Visualisation System dispatcher — checks the
// acceptance behaviour from UNIVERSAL-VIZ-SYSTEM_1787465850242.md: panels
// only render when their data is present, nothing is silently dropped, and
// density counts cap with a disclosure note.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReportVisualisations } from '../PanelRenderer';
import type { Finding } from '../../LandingPage';

function finding(overrides: Partial<Finding> & Pick<Finding, 'id' | 'parameter' | 'value' | 'normalRange' | 'status'>): Finding {
  return {
    explanation: 'Explanation text.',
    precautions: [],
    diet: [],
    risks: [],
    futureAnalysis: '',
    ...overrides,
  };
}

const noop = () => null;

describe('ReportVisualisations', () => {
  it('renders only CBC panels for a CBC-only report, not thyroid/kidney', () => {
    const findings = [
      finding({ id: '1', parameter: 'MCV', value: '105 fL', normalRange: '80-100 fL', status: 'warning' }),
      finding({ id: '2', parameter: 'MCH', value: '30 pg', normalRange: '27-33 pg', status: 'normal' }),
      finding({ id: '3', parameter: 'RDW', value: '15 %', normalRange: '11.5-14.5 %', status: 'warning' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getByText(/what your red blood cells look like/i)).toBeInTheDocument();
    expect(screen.queryByText(/your thyroid/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/your kidneys/i)).not.toBeInTheDocument();
  });

  it('renders the thyroid panel when TSH is present, scaled on-track even far out of range', () => {
    const findings = [
      finding({ id: '1', parameter: 'TSH', value: '45 mIU/L', normalRange: '0.4-4.0 mIU/L', status: 'critical' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getByText(/your thyroid/i)).toBeInTheDocument();
    expect(screen.getByText(/45 mIU\/L/)).toBeInTheDocument();
  });

  it('renders a ratio_pair panel only once both LDL and HDL are present', () => {
    const onlyLdl = [finding({ id: '1', parameter: 'LDL Cholesterol', value: '160 mg/dL', normalRange: '<100 mg/dL', status: 'critical' })];
    const { rerender } = render(<ReportVisualisations findings={onlyLdl} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.queryByText(/cholesterol balance/i)).not.toBeInTheDocument();

    const both = [
      ...onlyLdl,
      finding({ id: '2', parameter: 'HDL Cholesterol', value: '38 mg/dL', normalRange: '>40 mg/dL', status: 'warning' }),
    ];
    rerender(<ReportVisualisations findings={both} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getByText(/cholesterol balance/i)).toBeInTheDocument();
  });

  it('caps a density_count panel drawing and discloses the cap', () => {
    const findings = [
      finding({ id: '1', parameter: 'Pus Cells', value: '80 /hpf', normalRange: '0-5 /hpf', status: 'critical' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getByText(/what was seen in your urine sample/i)).toBeInTheDocument();
    expect(screen.getByText(/showing 40 of 80/i)).toBeInTheDocument();
  });

  it('never silently drops an unclaimed marker — it surfaces in "Other results"', () => {
    const findings = [
      finding({ id: '1', parameter: 'Vitamin D', value: '18 ng/mL', normalRange: '30-100 ng/mL', status: 'warning' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getByText(/other results/i)).toBeInTheDocument();
    expect(screen.getByText(/vitamin d/i)).toBeInTheDocument();
  });

  it('treats a finding with no numeric value as categorical rather than fabricating a number from stray digits', () => {
    const findings = [
      finding({ id: '1', parameter: 'Weird Marker', value: 'see note', normalRange: 'n/a', status: 'normal' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getAllByText(/weird marker/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/we couldn't read these/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/other results/i)).not.toBeInTheDocument();
  });

  it('renders a plain-language card plus a body-location diagram for a locatable imaging finding', () => {
    const findings = [
      finding({
        id: '1',
        parameter: 'Lumbar Spine MRI',
        value: 'Diffuse disc bulge at L4-L5 indenting the thecal sac',
        normalRange: '',
        status: 'warning',
        plainHeadline: 'A disc in your lower back is slightly bulging',
      }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getByText(/a disc in your lower back is slightly bulging/i)).toBeInTheDocument();
    expect(screen.getByText(/where this shows up on the body/i)).toBeInTheDocument();
  });

  it('never drops a required ratio_pair marker when its partner is unparseable — it degrades to a full categorical card instead of vanishing', () => {
    const findings = [
      finding({ id: '1', parameter: 'LDL Cholesterol', value: 'See attached lipid report', normalRange: '<100 mg/dL', status: 'warning' }),
      finding({ id: '2', parameter: 'HDL Cholesterol', value: '38 mg/dL', normalRange: '>40 mg/dL', status: 'warning' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    // The ratio can't be drawn without both numbers, so it must not render...
    expect(screen.queryByText(/cholesterol balance/i)).not.toBeInTheDocument();
    // ...but neither marker disappears: LDL gets a full categorical card,
    expect(screen.getAllByText(/ldl cholesterol/i).length).toBeGreaterThan(0);
    // and HDL (still numeric, but with a one-sided ">40" range we can't chart)
    // surfaces in the raw-text fallback rather than vanishing.
    expect(screen.getByText(/we couldn't read these/i)).toBeInTheDocument();
    expect(screen.getAllByText(/hdl cholesterol/i).length).toBeGreaterThan(0);
  });

  it('never drops a composition marker whose value is unparseable — an all-descriptive WBC differential still surfaces every member', () => {
    const findings = [
      finding({ id: '1', parameter: 'Neutrophils', value: 'not quantified', normalRange: '40-70 %', status: 'normal' }),
      finding({ id: '2', parameter: 'Lymphocytes', value: 'not quantified', normalRange: '20-40 %', status: 'normal' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    // No numeric member exists, so the stacked-bar composition panel must not render...
    expect(screen.queryByText(/your white blood cells/i)).not.toBeInTheDocument();
    // ...but both findings still get their own full categorical card.
    expect(screen.getAllByText(/neutrophils/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/lymphocytes/i).length).toBeGreaterThan(0);
  });

  it('never drops a density_count marker whose count is unparseable — it surfaces as a categorical card instead of vanishing from the urine panel', () => {
    const findings = [
      finding({ id: '1', parameter: 'Pus Cells', value: 'plenty', normalRange: '0-5 /hpf', status: 'warning' }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.queryByText(/what was seen in your urine sample/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/pus cells/i).length).toBeGreaterThan(0);
  });

  it('renders a plain-language card for a non-locatable categorical finding, without fabricating a diagram', () => {
    const findings = [
      finding({
        id: '1',
        parameter: 'Urine Colour',
        value: 'Dark amber',
        normalRange: 'Pale yellow',
        status: 'warning',
        plainHeadline: 'Your urine looks darker than usual',
      }),
    ];
    render(<ReportVisualisations findings={findings} renderActions={noop} renderToggle={noop} renderExpanded={noop} />);
    expect(screen.getByText(/your urine looks darker than usual/i)).toBeInTheDocument();
    expect(screen.queryByText(/where this shows up on the body/i)).not.toBeInTheDocument();
  });
});
