// Universal Visualisation System — panel registry.
// One row per panel. Adding support for a new test type is an edit HERE,
// never a new component. See attached_assets/UNIVERSAL-VIZ-SYSTEM_1787465850242.md §2.
import type { PanelDefinition } from './types';

export const PANEL_REGISTRY: PanelDefinition[] = [
  {
    key: 'cbc_red_cells',
    title: 'What your red blood cells look like',
    subtitle: 'Drawn from your MCV, MCH and RDW — these numbers describe size, colour and consistency',
    shape: 'morphology',
    markers: [
      { key: 'mcv', required: true }, { key: 'mch', required: true }, { key: 'rdw', required: true },
      // Optional: not required to render the panel (MCV/MCH/RDW alone are
      // enough), but hemoglobin/hematocrit/MCHC are near-universally printed
      // alongside them on a real CBC and should show up here rather than in
      // the generic "Other results" fallback.
      { key: 'hemoglobin' }, { key: 'hematocrit' }, { key: 'mchc' },
    ],
    options: { cellType: 'erythrocyte' },
  },
  {
    key: 'cbc_platelets',
    title: 'Your platelets',
    shape: 'morphology',
    markers: [{ key: 'platelet_count', required: true }, { key: 'mpv' }, { key: 'pdw' }],
    options: { cellType: 'platelet', primaryMarker: 'platelet_count' },
  },
  {
    key: 'cbc_white_cells',
    title: 'Your white blood cells',
    subtitle: 'The immune cells — each type shown against its healthy band',
    shape: 'composition',
    markers: [
      { key: 'neutrophils' }, { key: 'lymphocytes' },
      { key: 'monocytes' }, { key: 'eosinophils' }, { key: 'basophils' },
    ],
    options: {
      roles: {
        neutrophils: '— first responders', lymphocytes: '— memory & defence',
        monocytes: '— clean-up crew', eosinophils: '— allergy response',
        basophils: '— inflammation signals',
      },
    },
  },
  {
    key: 'thyroid',
    title: 'Your thyroid',
    subtitle: "The gland that sets your body's pace",
    shape: 'range_scalar',
    markers: [
      { key: 'tsh', required: true }, { key: 'free_t4' }, { key: 'free_t3' },
      { key: 'total_t3' }, { key: 'total_t4' },
    ],
  },
  {
    key: 'kidney',
    title: 'Your kidneys',
    shape: 'range_scalar',
    markers: [
      { key: 'creatinine' }, { key: 'egfr' }, { key: 'urea' },
      { key: 'sodium' }, { key: 'potassium' }, { key: 'chloride' }, { key: 'uric_acid' },
    ],
  },
  {
    key: 'liver',
    title: 'Your liver',
    shape: 'range_scalar',
    markers: [
      { key: 'sgot' }, { key: 'sgpt' }, { key: 'alkaline_phosphatase' }, { key: 'ggt' },
      { key: 'bilirubin_total' }, { key: 'albumin' },
    ],
  },
  {
    key: 'lipid_balance',
    title: 'Your cholesterol balance',
    subtitle: 'The relationship between these matters more than either number alone',
    shape: 'ratio_pair',
    markers: [{ key: 'ldl', required: true }, { key: 'hdl', required: true }],
    options: { goodMarker: 'hdl', label: 'LDL vs HDL' },
  },
  {
    // Sits directly beside lipid_balance (registry order = render order) so
    // the rest of a standard lipid profile — total cholesterol, triglycerides,
    // VLDL, non-HDL cholesterol — shows up next to the LDL/HDL ratio instead
    // of being scattered into "Other results". None are required: this panel
    // renders with whichever of the four the report actually included.
    key: 'lipid_extended',
    title: 'Your other lipid markers',
    subtitle: 'The rest of your lipid profile, alongside your LDL/HDL balance above',
    shape: 'range_scalar',
    markers: [
      { key: 'total_cholesterol' }, { key: 'triglycerides' },
      { key: 'vldl' }, { key: 'non_hdl_cholesterol' },
    ],
  },
  {
    // The Cholesterol/HDL Ratio previously had no alias/panel mapping at all
    // and fell through to the generic "Other results" fallback even though
    // it's part of the same lipid profile as lipid_balance/lipid_extended
    // right above it. Its own panel (not folded into lipid_extended) because
    // it's a ratio reading, not a plain concentration, like lipid_balance.
    key: 'lipid_ratio',
    title: 'Your cholesterol/HDL ratio',
    subtitle: 'A single number combining total cholesterol and HDL — lower is better',
    shape: 'range_scalar',
    markers: [{ key: 'cholesterol_hdl_ratio', required: true }],
  },
  {
    key: 'urine_microscopy',
    title: 'What was seen in your urine sample',
    shape: 'density_count',
    markers: [
      { key: 'pus_cells' }, { key: 'urine_rbc' }, { key: 'epithelial_cells' },
      { key: 'urine_uric_acid_crystals' }, { key: 'urine_triple_phosphate_crystals' },
    ],
    options: { unit: 'per field of view' },
  },
];

/**
 * Panel shown for any descriptive/imaging finding that isn't a numeric lab
 * value at all — populated dynamically from whatever categorical findings
 * are present, not from a fixed marker list like the rows above.
 */
export const IMAGING_PANEL: PanelDefinition = {
  key: 'imaging_findings',
  title: 'What the scan showed',
  shape: 'categorical',
  markers: [],
};
