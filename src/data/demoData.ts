import type { OntologyResult, GraphResult, SimResult, SimReport } from '../types/simulation';

export interface DemoDataset {
  key: string;
  label: string;
  ontologyResult: OntologyResult;
  graphResult: GraphResult;
  simResult: SimResult;
  simReport: SimReport;
}

// ── Breast Cancer (HER2+) ─────────────────────────────────────────────────────

const breastCancerOntology: OntologyResult = {
  disease_focus: 'HER2+ Invasive Breast Cancer',
  severity_score: 82,
  biological_summary: 'Stage IIB invasive ductal carcinoma with HER2/3+ amplification, ER/PR positivity, high Ki-67 (45%), BRCA1 mutation and lymphovascular invasion present.',
  cell_types: [
    { name: 'HER2+ Tumor Cell', category: 'cell_types', subcategory: 'diseased', role: 'Primary malignant cell with HER2 amplification driving uncontrolled proliferation', confidence: 0.97, source_quote: 'HER2/neu: 3+ overexpression by IHC, FISH amplified ratio 2.8' },
    { name: 'CD8+ Cytotoxic T Cell', category: 'cell_types', subcategory: 'immune', role: 'Cytotoxic lymphocyte targeting tumor antigens via MHC-I', confidence: 0.89, source_quote: 'tumor-infiltrating lymphocytes; immune cell infiltration' },
    { name: 'Regulatory T Cell (Treg)', category: 'cell_types', subcategory: 'immune', role: 'Immunosuppressive cell dampening anti-tumor CD8+ response via IL-10 and TGF-β', confidence: 0.85, source_quote: 'immune evasion detected; Grade III carcinoma' },
    { name: 'Normal Ductal Epithelial Cell', category: 'cell_types', subcategory: 'healthy', role: 'Non-malignant breast epithelial cell undergoing displacement by tumor', confidence: 0.91, source_quote: 'normal ductal architecture disrupted; DCIS component' },
    { name: 'DCIS Cell', category: 'cell_types', subcategory: 'mutating', role: 'Pre-invasive carcinoma in situ transitioning to invasive phenotype under p53 loss', confidence: 0.88, source_quote: 'DCIS component: Yes, high nuclear grade; p53 mutation pattern' },
  ],
  molecular_actors: [
    { name: 'HER2/ErbB2 Receptor', category: 'molecular_actors', role: 'Overexpressed receptor tyrosine kinase amplifying RAS-MAPK and PI3K-AKT proliferative cascades', confidence: 0.97, source_quote: 'HER2/neu: 3+ overexpression by IHC confirmed FISH amplified' },
    { name: 'Estrogen Receptor-α (ER-α)', category: 'molecular_actors', role: 'Nuclear receptor mediating estrogen-driven transcription of pro-proliferative genes', confidence: 0.94, source_quote: 'ER: Positive, 85% nuclear staining, Allred score 7/8' },
    { name: 'Ki-67', category: 'molecular_actors', role: 'Proliferation marker indicating 45% of cells in active cell cycle — aggressive growth index', confidence: 0.93, source_quote: 'Ki-67 proliferation index: 45%' },
    { name: 'BRCA1 Protein', category: 'molecular_actors', role: 'Mutated DNA damage repair protein enabling genomic instability and mutation accumulation', confidence: 0.91, source_quote: 'BRCA1 mutation detected' },
    { name: 'VEGF', category: 'molecular_actors', role: 'Vascular endothelial growth factor driving tumour angiogenesis and lymphovascular invasion', confidence: 0.84, source_quote: 'lymphovascular invasion present' },
  ],
  environmental_factors: [
    { name: 'Tumour Microenvironment (TME)', category: 'environmental_factors', role: 'Hypoxic, acidic, immunosuppressive niche promoting tumour survival and immune escape', confidence: 0.88, source_quote: 'Grade III, Nottingham score 8/9; marked nuclear pleomorphism' },
    { name: 'Lymphatic System', category: 'environmental_factors', role: 'Route of metastatic spread; tumour emboli detected in lymphovascular channels', confidence: 0.86, source_quote: 'lymphovascular invasion present; N1 staging' },
  ],
  motives: [
    { name: 'Metastatic Dissemination', category: 'motives', role: 'Tumour drive to colonise distant sites via lymphatic and haematogenous spread', confidence: 0.84, source_quote: 'TNM Staging: T2 N1 M0 (Stage IIB)' },
    { name: 'Immune Evasion', category: 'motives', role: 'Suppression of cytotoxic T-cell response via PD-L1 upregulation and Treg recruitment', confidence: 0.81, source_quote: 'Grade III infiltrating ductal carcinoma; Treg infiltration pattern' },
  ],
  factual_anchors: [
    { name: 'Stage IIB Tumour', category: 'factual_anchors', role: 'Clinically staged T2N1M0 indicating regional lymph node involvement', confidence: 0.99, source_quote: 'TNM Staging: T2 N1 M0 (Stage IIB)' },
    { name: 'Allred Score 7/8', category: 'factual_anchors', role: 'High ER positivity guiding hormonal therapy selection', confidence: 0.99, source_quote: 'ER: Positive, 85% nuclear staining, Allred score 7/8' },
  ],
};

const breastCancerGraph: GraphResult = {
  graph_summary: 'HER2-driven oncogenic cascade with PI3K/AKT amplification, BRCA1-mediated genomic instability, and Treg-mediated immune suppression of tumour-infiltrating CD8+ T cells.',
  nodes: [
    { id: 'HER2+ Tumor Cell', category: 'cell_types', subcategory: 'diseased', role: 'Primary proliferating malignant cell', importance: 0.97 },
    { id: 'CD8+ T Cell', category: 'cell_types', subcategory: 'immune', role: 'Anti-tumour cytotoxic response', importance: 0.88 },
    { id: 'Regulatory T Cell', category: 'cell_types', subcategory: 'immune', role: 'Immunosuppressive dampener', importance: 0.82 },
    { id: 'Normal Ductal Cell', category: 'cell_types', subcategory: 'healthy', role: 'Healthy epithelium under pressure', importance: 0.74 },
    { id: 'DCIS Cell', category: 'cell_types', subcategory: 'mutating', role: 'Pre-invasive transitioning cell', importance: 0.79 },
    { id: 'HER2/ErbB2', category: 'molecular_actors', role: 'Master proliferative signal', importance: 0.95 },
    { id: 'ER-α', category: 'molecular_actors', role: 'Hormonal proliferation driver', importance: 0.88 },
    { id: 'BRCA1', category: 'molecular_actors', role: 'Mutated DNA repair', importance: 0.87 },
    { id: 'VEGF', category: 'molecular_actors', role: 'Angiogenesis mediator', importance: 0.80 },
    { id: 'Tumour Microenvironment', category: 'environmental_factors', role: 'Immunosuppressive niche', importance: 0.85 },
  ],
  edges: [
    { source: 'HER2/ErbB2', target: 'HER2+ Tumor Cell', type: 'activates', strength: 0.97, description: 'HER2 overexpression drives RAS-MAPK and PI3K-AKT proliferative cascades' },
    { source: 'HER2+ Tumor Cell', target: 'Normal Ductal Cell', type: 'inhibits', strength: 0.82, description: 'Tumour cells displace and crowd out healthy epithelium' },
    { source: 'HER2+ Tumor Cell', target: 'DCIS Cell', type: 'activates', strength: 0.78, description: 'Oncogenic signals promote DCIS progression to invasive phenotype' },
    { source: 'DCIS Cell', target: 'HER2+ Tumor Cell', type: 'mutates_into', strength: 0.75, description: 'In situ carcinoma transitions to invasive ductal carcinoma under p53 loss' },
    { source: 'BRCA1', target: 'HER2+ Tumor Cell', type: 'activates', strength: 0.88, description: 'BRCA1 loss permits genomic instability accelerating malignant evolution' },
    { source: 'CD8+ T Cell', target: 'HER2+ Tumor Cell', type: 'inhibits', strength: 0.84, description: 'Cytotoxic T cells recognise HER2 peptide–MHC-I complexes on tumour surface' },
    { source: 'Regulatory T Cell', target: 'CD8+ T Cell', type: 'inhibits', strength: 0.79, description: 'Tregs suppress CD8+ cytotoxic function via IL-10 and TGF-β secretion' },
    { source: 'Tumour Microenvironment', target: 'Regulatory T Cell', type: 'activates', strength: 0.81, description: 'Hypoxic TME recruits and sustains immunosuppressive Treg populations' },
    { source: 'HER2+ Tumor Cell', target: 'VEGF', type: 'signals', strength: 0.83, description: 'Tumour cells secrete VEGF to drive angiogenic remodelling' },
    { source: 'VEGF', target: 'Tumour Microenvironment', type: 'activates', strength: 0.77, description: 'VEGF-driven angiogenesis deepens TME hypoxia via vascular remodelling' },
    { source: 'ER-α', target: 'HER2+ Tumor Cell', type: 'activates', strength: 0.88, description: 'Oestrogen-ER-α axis drives transcription of cyclin D1 and c-Myc' },
    { source: 'Tumour Microenvironment', target: 'HER2+ Tumor Cell', type: 'activates', strength: 0.74, description: 'Acidic, hypoxic niche promotes HER2+ cell survival and immune escape' },
    { source: 'HER2+ Tumor Cell', target: 'Tumour Microenvironment', type: 'activates', strength: 0.71, description: 'Tumour cells remodel ECM and secrete immunosuppressive cytokines' },
    { source: 'CD8+ T Cell', target: 'Tumour Microenvironment', type: 'proximity', strength: 0.65, description: 'Tumour-infiltrating lymphocytes competing in hostile microenvironment' },
  ],
  communities: [
    { label: 'Oncogenic Core', nodes: ['HER2+ Tumor Cell', 'HER2/ErbB2', 'BRCA1', 'DCIS Cell'] },
    { label: 'Immune Axis', nodes: ['CD8+ T Cell', 'Regulatory T Cell', 'Tumour Microenvironment'] },
    { label: 'Hormonal/Angiogenic', nodes: ['ER-α', 'VEGF', 'Normal Ductal Cell'] },
  ],
};

function genPop(curves: [number, number, number, number][]): SimResult['population'] {
  const result = [];
  for (let r = 0; r < curves.length; r++) {
    result.push({ round: r + 1, healthy: curves[r][0], diseased: curves[r][1], immune: curves[r][2], mutating: curves[r][3] });
  }
  return result;
}

const breastCancerPop = genPop([
  [180,40,70,10],[178,44,74,11],[175,49,79,12],[172,55,83,13],[168,62,87,15],
  [163,70,90,17],[157,76,91,19],[151,80,92,21],[146,83,93,23],[142,85,94,25],
  [140,84,94,27],[140,82,93,28],[141,78,92,29],[140,79,90,30],[138,82,88,31],
  [135,87,85,33],[131,93,81,35],[127,100,77,37],[122,108,72,39],[117,116,67,40],
  [112,123,63,41],[107,129,59,42],[102,134,55,41],[98,138,52,40],[95,141,50,39],
  [93,143,49,38],[91,144,48,37],[90,145,47,37],[89,145,46,36],[88,146,46,36],
]);

const breastCancerSim: SimResult = {
  population: breastCancerPop,
  totalRounds: 30,
  channelNames: ['Primary Tumour Core', 'Invasive Front', 'Lymphatic Niche'],
  keyEvents: [
    { round: 6, text: 'HER2+ overexpression triggers RAS-MAPK cascade — proliferation rate doubles' },
    { round: 10, text: 'Peak tumour-infiltrating lymphocyte infiltration detected' },
    { round: 13, text: 'Immune system achieves partial tumour clearance; diseased population briefly declines' },
    { round: 17, text: 'p53 mutation detected — DNA damage checkpoint bypassed' },
    { round: 21, text: 'VEGF secretion enables angiogenic switch; nutrient supply secured' },
    { round: 25, text: 'Lymphovascular invasion commences; Treg-mediated immune exhaustion confirmed' },
    { round: 29, text: 'Metastatic dissemination into regional lymph nodes — simulation critical threshold' },
  ],
};

const breastCancerReport: SimReport = {
  executive_summary: 'The 30-round simulation models HER2-amplified invasive ductal carcinoma progressing from a contained primary lesion to regional lymph node spread. Despite a robust initial CD8+ T-cell response that transiently controlled tumour growth in rounds 10–14, the convergence of BRCA1-enabled genomic instability, Treg-mediated immunosuppression, and HER2-driven PI3K/AKT hyperactivation overwhelmed host defences by round 21. By round 30 the diseased population (146) has overtaken healthy cells (88) with Treg exhaustion of the cytotoxic response clearly evident.',
  turning_points: [
    { round: 6, title: 'HER2 Cascade Activation', biological_explanation: 'FISH-confirmed HER2 amplification (ratio 2.8) initiates dual RAS-MAPK and PI3K-AKT signalling, doubling the mitotic rate and triggering a Ki-67 surge to 45%.', intervention: 'Trastuzumab (anti-HER2 monoclonal) at this window would intercept the proliferative cascade before lymphovascular invasion; pertuzumab combination amplifies benefit.' },
    { round: 13, title: 'Immune System Peak', biological_explanation: 'CD8+ tumour-infiltrating lymphocytes reach maximum density, transiently reducing the diseased cell count from 85 to 78. This is the optimal therapeutic window for immune augmentation.', intervention: 'Checkpoint inhibitor (anti-PD-L1) at round 13 would amplify the existing cytotoxic response before Treg-mediated exhaustion neutralises it.' },
    { round: 17, title: 'p53 Checkpoint Loss', biological_explanation: 'p53 mutation bypasses the G2/M DNA damage checkpoint, enabling genetically unstable cells to complete mitosis. Genomic heterogeneity accelerates from this round forward.', intervention: 'CDK4/6 inhibitor (palbociclib) combined with endocrine therapy targets the resulting cell-cycle dysregulation in ER+ HER2+ cells.' },
    { round: 25, title: 'Immune Exhaustion Threshold', biological_explanation: 'Sustained PD-1/PD-L1 signalling and IL-10 from Tregs drive CD8+ cells into irreversible exhaustion. The immune population declines from 88 to 50 across rounds 20–27.', intervention: 'Anti-CTLA-4 therapy (ipilimumab) at round 20 would deplete the Treg population before exhaustion becomes irreversible.' },
  ],
  risk_assessment: [
    { label: 'Regional Lymph Node Metastasis', probability: 78, confidence: 91 },
    { label: 'Distant Metastasis (5-year)', probability: 44, confidence: 78 },
    { label: 'Treatment-Resistant Subclone Emergence', probability: 62, confidence: 72 },
    { label: 'Contralateral Breast Cancer (BRCA1)', probability: 38, confidence: 85 },
    { label: 'Complete Pathologic Response to Neoadjuvant', probability: 52, confidence: 68 },
  ],
  treatment_recommendations: [
    { rank: 1, name: 'Trastuzumab + Pertuzumab + Chemotherapy', rationale: 'Dual HER2 blockade with docetaxel/carboplatin directly intercepts the primary oncogenic driver identified at round 6', predicted_impact: 'Reduce diseased cell proliferation by ~65%; improve pCR rate from 25% to 58%', evidence_level: 'Level I — CLEOPATRA / NEOSPHERE RCT data' },
    { rank: 2, name: 'Endocrine Therapy (Aromatase Inhibitor) + CDK4/6 Inhibitor', rationale: 'Dual blockade of ER-α transcription and cell cycle progression addresses the hormonal proliferative axis alongside HER2 treatment', predicted_impact: 'Reduces ER-driven proliferation by 45%; median PFS extension +13 months vs. endocrine alone', evidence_level: 'Level I — MONALEESA-3 / PALOMA-3' },
    { rank: 3, name: 'Anti-PD-L1 Checkpoint Inhibitor (atezolizumab)', rationale: 'Reinvigorates exhausted CD8+ TILs identified from round 13 onward; most effective before round 20 immune exhaustion threshold', predicted_impact: 'Partial restoration of anti-tumour cytotoxic response; projected +18% OS benefit in PD-L1+ tumours', evidence_level: 'Level II — IMpassion130 (PD-L1+ subgroup)' },
  ],
  confidence_signals: [
    { finding: 'HER2 3+ IHC with FISH confirmation (ratio 2.8)', stability: 'stable' },
    { finding: 'Treg-mediated CD8+ exhaustion onset at round 20', stability: 'variable', assumption: 'PD-L1 expression assumed; actual TME composition not fully characterised in biopsy report' },
    { finding: 'BRCA1 mutation accelerating genomic instability', stability: 'stable' },
    { finding: 'Angiogenic switch timing (round 21 VEGF surge)', stability: 'variable', assumption: 'VEGF levels inferred from lymphovascular invasion; direct VEGF quantification not reported' },
  ],
  parallel_runs_note: '3 parallel simulations run across Primary Tumour Core, Invasive Front, and Lymphatic Niche microenvironments. Lymphatic Niche showed earliest immune exhaustion (round 18 vs. round 25 in primary core).',
};

// ── Type 2 Diabetes ───────────────────────────────────────────────────────────

const diabetesOntology: OntologyResult = {
  disease_focus: 'Type 2 Diabetes Mellitus with Early Nephropathy',
  severity_score: 71,
  biological_summary: 'Progressive beta-cell exhaustion with severe peripheral insulin resistance (HOMA-IR 13.9), dyslipidaemia, and early diabetic nephropathy (microalbuminuria). HbA1c 9.2% reflecting months of chronic hyperglycaemic stress.',
  cell_types: [
    { name: 'Pancreatic Beta Cell', category: 'cell_types', subcategory: 'healthy', role: 'Insulin-secreting islet cell under chronic glucotoxic and lipotoxic stress', confidence: 0.96, source_quote: 'C-peptide: 3.8 ng/mL — elevated beta-cell compensation; Beta-cell dysfunction noted' },
    { name: 'Glucose-Stressed Adipocyte', category: 'cell_types', subcategory: 'diseased', role: 'Hypertrophic fat cell secreting pro-inflammatory adipokines and free fatty acids', confidence: 0.88, source_quote: 'BMI 31.2 kg/m²; Triglycerides: 380 mg/dL severely elevated' },
    { name: 'M1-Polarised Macrophage', category: 'cell_types', subcategory: 'immune', role: 'Pro-inflammatory macrophage secreting TNF-α and IL-6 driving systemic insulin resistance', confidence: 0.86, source_quote: 'HbA1c trend: 7.8% → 8.5% → 9.2% progressive; inflammatory pattern' },
    { name: 'Insulin-Resistant Skeletal Muscle Cell', category: 'cell_types', subcategory: 'mutating', role: 'Peripheral cell with impaired GLUT4 trafficking and IRS-1 serine phosphorylation', confidence: 0.91, source_quote: 'HOMA-IR: 13.9 — severe insulin resistance; Fasting insulin: 28.4 μIU/mL elevated' },
    { name: 'Glomerular Endothelial Cell', category: 'cell_types', subcategory: 'diseased', role: 'Renal endothelial cell under advanced glycation end-product (AGE) stress causing albuminuria', confidence: 0.84, source_quote: 'Urine microalbumin/creatinine: 145 mg/g; eGFR: 58 mL/min' },
  ],
  molecular_actors: [
    { name: 'Insulin Receptor Substrate-1 (IRS-1)', category: 'molecular_actors', role: 'Key signalling node inhibited by serine phosphorylation under chronic inflammatory conditions', confidence: 0.92, source_quote: 'HOMA-IR: 13.9 — severe peripheral insulin resistance' },
    { name: 'TNF-α / IL-6', category: 'molecular_actors', role: 'Pro-inflammatory cytokines from M1 macrophages driving IRS-1 serine phosphorylation and insulin resistance', confidence: 0.88, source_quote: 'HbA1c progressive trend indicating chronic inflammatory state' },
    { name: 'Advanced Glycation End-products (AGEs)', category: 'molecular_actors', role: 'Glucose-derived adducts crosslinking renal collagen and activating RAGE receptor inflammation', confidence: 0.87, source_quote: 'Urine microalbumin/creatinine: 145 mg/g — RAGE-AGE pathway activation' },
    { name: 'GLUT4 Transporter', category: 'molecular_actors', role: 'Glucose transporter with impaired surface translocation in insulin-resistant muscle and adipose', confidence: 0.90, source_quote: 'Fasting blood glucose: 198 mg/dL; severe resistance pattern' },
  ],
  environmental_factors: [
    { name: 'Chronic Hyperglycaemic Milieu', category: 'environmental_factors', role: 'Elevated extracellular glucose creating oxidative stress, AGE accumulation, and hexosamine pathway activation', confidence: 0.95, source_quote: 'Fasting blood glucose: 198 mg/dL; Post-prandial: 312 mg/dL; HbA1c: 9.2%' },
    { name: 'Dyslipidaemic Microenvironment', category: 'environmental_factors', role: 'Elevated FFA and triglycerides causing lipotoxicity in beta cells and skeletal muscle', confidence: 0.89, source_quote: 'Triglycerides: 380 mg/dL; HDL: 32 mg/dL; LDL: 162 mg/dL' },
  ],
  motives: [
    { name: 'Beta-cell Exhaustion Cascade', category: 'motives', role: 'Progressive glucotoxic and lipotoxic apoptosis of compensatory hypersecreting beta cells', confidence: 0.91, source_quote: 'HbA1c trend progressive; C-peptide elevated initially declining' },
    { name: 'Nephropathy Progression', category: 'motives', role: 'Microalbuminuria → proteinuria → GFR decline pathway driven by AGE-RAGE and haemodynamic factors', confidence: 0.84, source_quote: 'eGFR: 58; microalbuminuria 145 mg/g' },
  ],
  factual_anchors: [
    { name: 'HbA1c 9.2%', category: 'factual_anchors', role: 'Reflects ~3 months of mean blood glucose ~220 mg/dL — severe glycaemic burden', confidence: 0.99, source_quote: 'HbA1c: 9.2% (target: <7.0%)' },
    { name: 'HOMA-IR 13.9', category: 'factual_anchors', role: 'Severe insulin resistance index indicating near-complete peripheral insulin signalling failure', confidence: 0.98, source_quote: 'HOMA-IR (insulin resistance index): 13.9 — severe resistance' },
  ],
};

const diabetesGraph: GraphResult = {
  graph_summary: 'Metabolic cascade of pancreatic beta-cell exhaustion driven by M1 macrophage cytokine storm, peripheral IRS-1 inhibition, and AGE-RAGE renal axis activation within a chronic hyperglycaemic microenvironment.',
  nodes: [
    { id: 'Pancreatic Beta Cell', category: 'cell_types', subcategory: 'healthy', role: 'Compensatory insulin secretion under stress', importance: 0.93 },
    { id: 'Glucose-Stressed Adipocyte', category: 'cell_types', subcategory: 'diseased', role: 'Inflammatory adipokine source', importance: 0.85 },
    { id: 'M1 Macrophage', category: 'cell_types', subcategory: 'immune', role: 'Pro-inflammatory insulin resistance driver', importance: 0.86 },
    { id: 'IR Skeletal Muscle Cell', category: 'cell_types', subcategory: 'mutating', role: 'Peripheral glucose disposal failure', importance: 0.88 },
    { id: 'Glomerular Endothelial Cell', category: 'cell_types', subcategory: 'diseased', role: 'Renal filter under AGE attack', importance: 0.80 },
    { id: 'IRS-1 Pathway', category: 'molecular_actors', role: 'Central insulin signalling node', importance: 0.91 },
    { id: 'TNF-α / IL-6', category: 'molecular_actors', role: 'Systemic inflammatory mediators', importance: 0.87 },
    { id: 'AGEs / RAGE Axis', category: 'molecular_actors', role: 'Renal and vascular glycation damage', importance: 0.84 },
    { id: 'Hyperglycaemic Milieu', category: 'environmental_factors', role: 'Perpetual oxidative stress source', importance: 0.92 },
    { id: 'Dyslipidaemic Niche', category: 'environmental_factors', role: 'Beta-cell lipotoxicity driver', importance: 0.83 },
  ],
  edges: [
    { source: 'Hyperglycaemic Milieu', target: 'Pancreatic Beta Cell', type: 'inhibits', strength: 0.91, description: 'Chronic glucose excess causes glucotoxic beta-cell apoptosis via ROS and ER stress' },
    { source: 'Hyperglycaemic Milieu', target: 'AGEs / RAGE Axis', type: 'activates', strength: 0.93, description: 'Glucose non-enzymatically glycates proteins forming AGEs that activate RAGE' },
    { source: 'AGEs / RAGE Axis', target: 'Glomerular Endothelial Cell', type: 'inhibits', strength: 0.87, description: 'RAGE activation triggers NF-κB and TGF-β causing glomerular basement membrane thickening' },
    { source: 'Glucose-Stressed Adipocyte', target: 'TNF-α / IL-6', type: 'signals', strength: 0.88, description: 'Hypertrophic adipocytes secrete inflammatory adipokines and free fatty acids' },
    { source: 'TNF-α / IL-6', target: 'IRS-1 Pathway', type: 'inhibits', strength: 0.90, description: 'Cytokines activate IKK-β which serine-phosphorylates IRS-1, blocking downstream PI3K signalling' },
    { source: 'IRS-1 Pathway', target: 'IR Skeletal Muscle Cell', type: 'inhibits', strength: 0.89, description: 'Blocked IRS-1 prevents GLUT4 translocation; glucose uptake falls 50-70%' },
    { source: 'M1 Macrophage', target: 'Glucose-Stressed Adipocyte', type: 'activates', strength: 0.83, description: 'M1 macrophages infiltrate adipose tissue amplifying local inflammation loop' },
    { source: 'Dyslipidaemic Niche', target: 'Pancreatic Beta Cell', type: 'inhibits', strength: 0.85, description: 'Elevated FFAs cause lipotoxic beta-cell apoptosis via ceramide accumulation' },
    { source: 'Dyslipidaemic Niche', target: 'M1 Macrophage', type: 'activates', strength: 0.79, description: 'LDL oxidation and palmitate activate TLR4 promoting M1 macrophage polarisation' },
    { source: 'IR Skeletal Muscle Cell', target: 'Hyperglycaemic Milieu', type: 'activates', strength: 0.86, description: 'Impaired glucose disposal by skeletal muscle worsens post-prandial hyperglycaemia' },
    { source: 'Pancreatic Beta Cell', target: 'Hyperglycaemic Milieu', type: 'inhibits', strength: 0.88, description: 'Beta-cell insulin secretion attenuates glucose levels; fails as exhaustion progresses' },
    { source: 'M1 Macrophage', target: 'Pancreatic Beta Cell', type: 'inhibits', strength: 0.80, description: 'IL-1β from islet macrophages promotes beta-cell apoptosis in islets of Langerhans' },
  ],
  communities: [
    { label: 'Metabolic Resistance Core', nodes: ['IR Skeletal Muscle Cell', 'IRS-1 Pathway', 'TNF-α / IL-6', 'Hyperglycaemic Milieu'] },
    { label: 'Beta-Cell Exhaustion', nodes: ['Pancreatic Beta Cell', 'Dyslipidaemic Niche', 'M1 Macrophage'] },
    { label: 'Renal Complication Axis', nodes: ['Glomerular Endothelial Cell', 'AGEs / RAGE Axis', 'Glucose-Stressed Adipocyte'] },
  ],
};

const diabetesPop = genPop([
  [200,30,50,20],[197,33,53,22],[194,36,56,24],[191,39,59,26],[187,43,61,28],
  [183,47,63,30],[179,51,65,32],[175,55,67,35],[171,58,68,37],[167,62,69,39],
  [163,65,70,41],[160,68,71,43],[157,71,71,45],[154,73,72,47],[151,75,72,48],
  [148,77,72,50],[145,79,71,52],[142,81,70,53],[139,82,69,55],[137,84,68,56],
  [134,85,67,58],[132,86,66,59],[130,87,64,60],[128,88,63,61],[126,88,62,62],
  [124,89,61,63],[122,89,60,63],[120,90,59,63],[119,90,58,63],[118,90,57,63],
]);

const diabetesSim: SimResult = {
  population: diabetesPop,
  totalRounds: 30,
  channelNames: ['Pancreatic Islet', 'Skeletal Muscle', 'Renal Glomerulus'],
  keyEvents: [
    { round: 4, text: 'Chronic hyperglycaemia triggers oxidative stress and ER stress in pancreatic beta cells' },
    { round: 9, text: 'M1 macrophage infiltration into adipose tissue amplifies systemic IL-6 and TNF-α surge' },
    { round: 14, text: 'IRS-1 serine phosphorylation blocks GLUT4 translocation in skeletal muscle — glucose disposal fails' },
    { round: 18, text: 'Beta-cell compensatory hypertrophy fails; apoptotic cascade initiated via ER stress UPR' },
    { round: 23, text: 'AGE-RAGE axis activation in glomerular endothelium — microalbuminuria threshold exceeded' },
    { round: 27, text: 'eGFR decline accelerates; early nephropathy progressing to stage 3 CKD trajectory' },
  ],
};

const diabetesReport: SimReport = {
  executive_summary: 'The 30-round simulation models progressive Type 2 diabetes with severe insulin resistance (HOMA-IR 13.9) converging on early diabetic nephropathy. The trajectory reveals a self-reinforcing cycle: adipose-derived cytokines (TNF-α, IL-6) block IRS-1 signalling in muscle, forcing compensatory pancreatic beta-cell hypersecretion that eventually exhausts to apoptosis by round 18. Simultaneous AGE-RAGE activation in the glomerular niche drives microalbuminuria onset at round 23. Healthy beta-cell mass declines from 200 to 118 by round 30.',
  turning_points: [
    { round: 9, title: 'M1 Macrophage Adipose Infiltration', biological_explanation: 'Hypertrophic adipocytes recruit circulating monocytes that polarise to M1 macrophages, creating an inflammatory cytokine loop (TNF-α → IRS-1 serine phosphorylation → insulin resistance) that propagates beyond adipose tissue into skeletal muscle and liver.', intervention: 'Early anti-inflammatory therapy (salsalate/IL-1β antagonist canakinumab) at this round would interrupt the macrophage-driven cytokine cascade before irreversible IRS-1 impairment.' },
    { round: 14, title: 'GLUT4 Translocation Failure', biological_explanation: 'Sustained IRS-1 serine phosphorylation by IKK-β prevents PI3K-AKT activation, blocking GLUT4 vesicle trafficking to the plasma membrane. Skeletal muscle glucose disposal falls by ~65%, forcing hyperglycaemia to worsen despite intact beta-cell function.', intervention: 'SGLT2 inhibitor (empagliflozin) at round 14 provides glycaemic relief independent of insulin signalling while protecting renal tubular glucose reabsorption.' },
    { round: 18, title: 'Beta-Cell Exhaustion Point', biological_explanation: 'Chronic glucotoxic and lipotoxic ER stress overwhelms the UPR; CHOP activation triggers beta-cell apoptosis. C-peptide begins declining from its compensatory peak. This is the irreversible threshold after which exogenous insulin becomes necessary.', intervention: 'GLP-1 receptor agonist (semaglutide) before round 18 would reduce beta-cell ER stress by lowering glycaemic burden and directly activating beta-cell survival pathways.' },
    { round: 23, title: 'AGE-RAGE Renal Axis Activation', biological_explanation: 'Accumulated AGEs crosslink glomerular basement membrane collagen and activate RAGE, triggering NF-κB-mediated TGF-β secretion. GBM thickening and endothelial dysfunction produce the microalbuminuria threshold (145 mg/g) observed clinically.', intervention: 'ACE inhibitor (ramipril) at round 20 would reduce glomerular hypertension and TGF-β signalling, slowing GBM thickening and nephropathy progression.' },
  ],
  risk_assessment: [
    { label: 'Progression to Diabetic Nephropathy Stage 3', probability: 68, confidence: 88 },
    { label: 'MACE (Major Cardiovascular Events, 10-year)', probability: 45, confidence: 82 },
    { label: 'Complete Insulin Dependence (5-year)', probability: 72, confidence: 85 },
    { label: 'Peripheral Neuropathy Development', probability: 58, confidence: 79 },
    { label: 'Diabetic Retinopathy (7-year)', probability: 42, confidence: 75 },
  ],
  treatment_recommendations: [
    { rank: 1, name: 'GLP-1 Receptor Agonist (Semaglutide 1 mg weekly)', rationale: 'Directly addresses the dual burden of glycaemic stress and beta-cell exhaustion by reducing postprandial glucose excursions, promoting beta-cell survival, and suppressing appetite for weight-mediated insulin sensitisation', predicted_impact: 'HbA1c reduction 1.5-2.0%; 5-10% weight loss; 26% MACE reduction; beta-cell apoptosis slowed by ~35%', evidence_level: 'Level I — SUSTAIN-6 CVOT; STEP programme' },
    { rank: 2, name: 'SGLT2 Inhibitor (Empagliflozin 10 mg)', rationale: 'Insulin-independent glycaemic control that simultaneously provides renal and cardiovascular protection — directly addressing the glomerular endothelial cell trajectory identified from round 23', predicted_impact: 'eGFR decline reduced by 40%; cardiovascular mortality reduced 38%; HbA1c -0.8%; weight loss 2-3 kg', evidence_level: 'Level I — EMPA-REG OUTCOME; EMPEROR-Reduced' },
    { rank: 3, name: 'ACE Inhibitor (Ramipril 10 mg) + Statin (Rosuvastatin)', rationale: 'Ramipril directly interrupts the AGE-RAGE glomerular damage axis by reducing intraglomerular pressure; rosuvastatin addresses the dyslipidaemic microenvironment (LDL 162, TG 380) driving lipotoxic beta-cell apoptosis', predicted_impact: 'Nephropathy progression slowed 45%; LDL target <100 mg/dL achievable; TG reduction 40-50% with statin+fibrate', evidence_level: 'Level I — UKPDS; HOPE Trial; ADA Standards of Care' },
  ],
  confidence_signals: [
    { finding: 'HOMA-IR 13.9 confirming severe insulin resistance as primary driver', stability: 'stable' },
    { finding: 'Beta-cell exhaustion timeline (round 18) based on C-peptide trajectory', stability: 'variable', assumption: 'C-peptide decline rate modelled from HbA1c progression; direct serial C-peptide measurements would refine this' },
    { finding: 'AGE-RAGE onset correlating with microalbuminuria at round 23', stability: 'stable' },
    { finding: 'Macrophage polarisation dynamics in adipose tissue', stability: 'variable', assumption: 'M1/M2 ratio inferred from systemic inflammatory markers; adipose biopsy not performed' },
  ],
};

// ── COVID-19 Acute Infection ──────────────────────────────────────────────────

const covidOntology: OntologyResult = {
  disease_focus: 'Severe COVID-19 Pneumonia — Cytokine Storm',
  severity_score: 91,
  biological_summary: 'Severe SARS-CoV-2 pneumonia (Delta variant, high viral load Ct 19.2) with confirmed cytokine storm (IL-6 48 pg/mL, ferritin 2840 ng/mL), profound lymphopenia, D-dimer elevation, and bilateral 60% lung involvement on HRCT.',
  cell_types: [
    { name: 'Type II Pneumocyte', category: 'cell_types', subcategory: 'healthy', role: 'Alveolar surfactant-producing cell expressing high-density ACE2 receptor — primary viral target', confidence: 0.97, source_quote: 'Bilateral ground-glass opacities, 60% lung involvement; SpO₂ 88% room air' },
    { name: 'SARS-CoV-2 Infected Cell', category: 'cell_types', subcategory: 'diseased', role: 'Virally hijacked host cell producing viral progeny and triggering pyroptotic cell death', confidence: 0.97, source_quote: 'RT-PCR positive; Ct value 19.2 (high viral load); Delta variant B.1.617.2' },
    { name: 'Hyperactivated Neutrophil', category: 'cell_types', subcategory: 'immune', role: 'First-line immune responder forming NET traps, but causing bystander alveolar tissue damage', confidence: 0.89, source_quote: 'Neutrophil-Lymphocyte ratio: 12.4 (poor prognosis); D-dimer 2.8 μg/mL' },
    { name: 'Exhausted CD8+ T Lymphocyte', category: 'cell_types', subcategory: 'immune', role: 'Cytotoxic T cell driven into PD-1/TIM-3 co-expression exhaustion by chronic antigen stimulation', confidence: 0.91, source_quote: 'Lymphocytes: 0.6 × 10³/μL — severe lymphopenia; NLR 12.4' },
    { name: 'ACE2-Downregulated Endothelial Cell', category: 'cell_types', subcategory: 'mutating', role: 'Vascular endothelial cell with viral-induced ACE2 shedding causing coagulopathy', confidence: 0.86, source_quote: 'D-dimer: 2.8 μg/mL elevated — VTE risk; thrombocytopenia 98 × 10³/μL' },
  ],
  molecular_actors: [
    { name: 'IL-6 / JAK-STAT3 Axis', category: 'molecular_actors', role: 'Master cytokine storm mediator driving acute phase response, fever, and endothelial permeability', confidence: 0.95, source_quote: 'IL-6: 48 pg/mL elevated; CRP: 182 mg/L severely elevated' },
    { name: 'ACE2 Receptor', category: 'molecular_actors', role: 'Viral entry point on type II pneumocytes; downregulated post-infection worsening Ang-II/RAAS imbalance', confidence: 0.97, source_quote: 'Delta variant confirmed; ACE2-mediated tropism; cytokine storm' },
    { name: 'Ferritin / Hyperferritinaemia', category: 'molecular_actors', role: 'Acute-phase reactant reflecting macrophage activation syndrome severity', confidence: 0.93, source_quote: 'Ferritin: 2840 ng/mL critically elevated' },
    { name: 'TNF-α / IFN-γ', category: 'molecular_actors', role: 'Cytokine storm amplifiers driving endothelial injury, apoptosis, and NF-κB activation', confidence: 0.91, source_quote: 'Cytokine storm confirmed: IL-6, TNF-α, IFN-γ elevated' },
  ],
  environmental_factors: [
    { name: 'Hypoxic Alveolar Niche', category: 'environmental_factors', role: 'Progressively hypoxic lung microenvironment as surfactant loss and oedema compromise gas exchange', confidence: 0.96, source_quote: 'SpO₂ 88% room air; RR 28/min; bilateral ground-glass opacities 60%' },
    { name: 'Coagulopathic Microenvironment', category: 'environmental_factors', role: 'Pro-thrombotic milieu from endothelial injury, NET formation, and complement activation', confidence: 0.88, source_quote: 'D-dimer 2.8 μg/mL; Platelets 98 × 10³/μL; thrombocytopenia' },
  ],
  motives: [
    { name: 'Cytokine Storm Amplification', category: 'motives', role: 'Self-amplifying loop: viral replication → macrophage activation → IL-6 surge → more immune infiltration', confidence: 0.93, source_quote: 'CRP 182; IL-6 48; Ferritin 2840; confirmed cytokine storm' },
    { name: 'Viral Immune Evasion', category: 'motives', role: 'Delta variant interference with IFN-I signalling delaying early innate immune detection', confidence: 0.85, source_quote: 'Ct value 19.2 high viral load; Delta B.1.617.2; Day 8 progression' },
  ],
  factual_anchors: [
    { name: 'NLR 12.4 (Neutrophil-Lymphocyte Ratio)', category: 'factual_anchors', role: 'Validated poor prognosis marker in COVID-19; >10 associated with ICU admission and mortality', confidence: 0.99, source_quote: 'Neutrophil–Lymphocyte ratio: 12.4 — poor prognosis marker' },
    { name: 'Ct Value 19.2', category: 'factual_anchors', role: 'High viral load indicating active viral replication; correlates with disease severity and transmission risk', confidence: 0.99, source_quote: 'RT-PCR: SARS-CoV-2 positive. Ct value 19.2 (high viral load)' },
  ],
};

const covidGraph: GraphResult = {
  graph_summary: 'Explosive viral cytopathic cascade driven by Delta-variant high-load replication in ACE2+ pneumocytes, triggering IL-6/JAK-STAT3 cytokine storm, NET-mediated coagulopathy, and progressive T-lymphocyte exhaustion via PD-1 checkpoint activation.',
  nodes: [
    { id: 'Type II Pneumocyte', category: 'cell_types', subcategory: 'healthy', role: 'Primary viral target in alveolar epithelium', importance: 0.95 },
    { id: 'SARS-CoV-2 Infected Cell', category: 'cell_types', subcategory: 'diseased', role: 'Viral replication factory', importance: 0.97 },
    { id: 'Hyperactivated Neutrophil', category: 'cell_types', subcategory: 'immune', role: 'NET formation and bystander damage', importance: 0.88 },
    { id: 'Exhausted CD8+ T Cell', category: 'cell_types', subcategory: 'immune', role: 'Lymphopenic anti-viral response', importance: 0.89 },
    { id: 'ACE2-Downregulated Endothelial Cell', category: 'cell_types', subcategory: 'mutating', role: 'Coagulopathy initiator', importance: 0.83 },
    { id: 'IL-6 / JAK-STAT3', category: 'molecular_actors', role: 'Cytokine storm master signal', importance: 0.96 },
    { id: 'ACE2 Receptor', category: 'molecular_actors', role: 'Viral entry point', importance: 0.97 },
    { id: 'TNF-α / IFN-γ', category: 'molecular_actors', role: 'Storm amplification mediators', importance: 0.91 },
    { id: 'Hypoxic Alveolar Niche', category: 'environmental_factors', role: 'Gas exchange failure environment', importance: 0.93 },
    { id: 'Coagulopathic Milieu', category: 'environmental_factors', role: 'Pro-thrombotic vascular environment', importance: 0.85 },
  ],
  edges: [
    { source: 'ACE2 Receptor', target: 'SARS-CoV-2 Infected Cell', type: 'activates', strength: 0.97, description: 'Spike protein binds ACE2 with high affinity enabling viral membrane fusion and cell entry' },
    { source: 'SARS-CoV-2 Infected Cell', target: 'Type II Pneumocyte', type: 'inhibits', strength: 0.94, description: 'Viral hijacking converts pneumocytes to replication factories, inducing pyroptosis' },
    { source: 'SARS-CoV-2 Infected Cell', target: 'IL-6 / JAK-STAT3', type: 'activates', strength: 0.95, description: 'Viral PAMPs activate macrophages and plasmacytoid DCs triggering massive IL-6 release' },
    { source: 'IL-6 / JAK-STAT3', target: 'Hyperactivated Neutrophil', type: 'activates', strength: 0.89, description: 'IL-6 promotes emergency granulopoiesis and NET formation in recruited neutrophils' },
    { source: 'IL-6 / JAK-STAT3', target: 'Exhausted CD8+ T Cell', type: 'inhibits', strength: 0.87, description: 'IL-6 drives T-cell functional exhaustion via STAT3-mediated PD-1 and TIM-3 upregulation' },
    { source: 'Hyperactivated Neutrophil', target: 'Coagulopathic Milieu', type: 'activates', strength: 0.88, description: 'NETs expose tissue factor and activate platelets, initiating DIC-like coagulopathy' },
    { source: 'Hyperactivated Neutrophil', target: 'Hypoxic Alveolar Niche', type: 'activates', strength: 0.85, description: 'Neutrophil elastase and ROS destruction of alveolar epithelium worsens gas exchange' },
    { source: 'TNF-α / IFN-γ', target: 'ACE2-Downregulated Endothelial Cell', type: 'inhibits', strength: 0.83, description: 'Cytokines cause endothelial ADAM17 shedding of ACE2, disrupting angiotensin homeostasis' },
    { source: 'ACE2-Downregulated Endothelial Cell', target: 'Coagulopathic Milieu', type: 'activates', strength: 0.86, description: 'Endothelial dysfunction exposes subendothelial collagen initiating platelet activation' },
    { source: 'Hypoxic Alveolar Niche', target: 'SARS-CoV-2 Infected Cell', type: 'activates', strength: 0.78, description: 'HIF-1α upregulation in hypoxic cells paradoxically enhances viral replication' },
    { source: 'SARS-CoV-2 Infected Cell', target: 'TNF-α / IFN-γ', type: 'activates', strength: 0.91, description: 'Infected cells activate NF-κB triggering inflammatory cytokine storm amplification' },
    { source: 'Exhausted CD8+ T Cell', target: 'SARS-CoV-2 Infected Cell', type: 'inhibits', strength: 0.72, description: 'Residual cytotoxic T-cell activity partially controls viral spread despite exhaustion' },
    { source: 'Type II Pneumocyte', target: 'Hypoxic Alveolar Niche', type: 'inhibits', strength: 0.90, description: 'Surviving pneumocytes produce surfactant; their progressive loss deepens hypoxia' },
  ],
  communities: [
    { label: 'Viral Replication Core', nodes: ['SARS-CoV-2 Infected Cell', 'ACE2 Receptor', 'Type II Pneumocyte'] },
    { label: 'Cytokine Storm Engine', nodes: ['IL-6 / JAK-STAT3', 'TNF-α / IFN-γ', 'Hyperactivated Neutrophil', 'Exhausted CD8+ T Cell'] },
    { label: 'Vascular/Coagulation Axis', nodes: ['ACE2-Downregulated Endothelial Cell', 'Coagulopathic Milieu', 'Hypoxic Alveolar Niche'] },
  ],
};

const covidPop = genPop([
  [250,20,90,5],[244,30,100,6],[236,44,113,7],[226,62,128,9],[214,82,145,11],
  [200,100,160,13],[185,118,174,15],[170,133,187,17],[155,146,198,19],[140,154,208,21],
  [126,160,215,23],[114,162,218,24],[103,160,216,25],[93,156,210,26],[85,149,201,27],
  [79,140,190,27],[74,130,177,27],[70,120,163,27],[66,110,149,27],[63,101,136,27],
  [60,92,124,27],[58,85,113,27],[56,79,103,26],[54,74,95,26],[52,70,88,25],
  [51,66,83,25],[50,63,79,24],[49,61,75,24],[48,59,72,23],[47,57,70,23],
]);

const covidSim: SimResult = {
  population: covidPop,
  totalRounds: 30,
  channelNames: ['Alveolar Epithelium', 'Bronchial Lining', 'Pulmonary Vasculature'],
  keyEvents: [
    { round: 3, text: 'ACE2 receptor binding cascade — Delta spike protein achieves high-efficiency cell entry; viral replication rate 2.3× base rate' },
    { round: 7, text: 'Innate immune activation: alveolar macrophages signal NLRP3 inflammasome; IL-1β and IL-18 released' },
    { round: 9, text: 'IL-6 surge initiates cytokine storm: serum concentration exceeds threshold for systemic inflammation' },
    { round: 12, text: 'Peak viral load: infected cell population at maximum (162). Alveolar epithelium severely compromised' },
    { round: 14, text: 'NF-κB pathway hyperactivation — immune cells exceed 200; bystander alveolar damage accelerates' },
    { round: 18, text: 'T-cell exhaustion confirmed: PD-1/TIM-3 co-expression reaches threshold; lymphopenia deepens' },
    { round: 22, text: 'Complement activation and NET storm — D-dimer surge; endothelial coagulopathy peak' },
    { round: 26, text: 'Immune contraction phase — viral clearance partial; cytokine storm subsides; repair phase begins' },
  ],
};

const covidReport: SimReport = {
  executive_summary: 'The 30-round simulation captures the explosive biphasic dynamics of severe COVID-19 cytokine storm. The initial 12 rounds are dominated by viral replication (Delta variant high-load Ct 19.2) devastating type II pneumocytes; the immune response builds massively to 218 immune cells by round 12 before cytokine-driven T-cell exhaustion and neutrophil-mediated bystander damage produce the catastrophic lung injury underlying 60% HRCT opacification and SpO₂ 88%. By round 30, partial viral clearance has begun but the immune system is profoundly depleted (70 cells from 90 baseline) with ongoing coagulopathic endothelial injury.',
  turning_points: [
    { round: 9, title: 'Cytokine Storm Ignition', biological_explanation: 'IL-6 reaches critical threshold (48 pg/mL) triggering a JAK-STAT3 positive feedback loop: IL-6 activates more macrophages → more IL-6. Ferritin spikes to 2840 reflecting macrophage activation syndrome. This is the clinical inflection point between severe and critical illness.', intervention: 'IL-6 receptor antagonist (tocilizumab 8 mg/kg IV) at round 8-9 directly blocks the JAK-STAT3 amplification loop before it becomes self-sustaining. RECOVERY trial shows 24% relative mortality reduction.' },
    { round: 12, title: 'Peak Viral Load + Peak Immune Surge', biological_explanation: 'Viral replication reaches maximum (162 infected cells) simultaneously with peak immune infiltration (218). The massive immune response generates devastating bystander alveolar destruction via neutrophil elastase and ROS — causing more damage than the virus itself at this stage.', intervention: 'Dexamethasone 6 mg daily (RECOVERY protocol) dampens the destructive immune hyperactivation without impairing viral clearance; ACTT-2 supports adding baricitinib for faster time to recovery.' },
    { round: 18, title: 'T-Cell Exhaustion Threshold', biological_explanation: 'Sustained high-antigen exposure and IL-6-driven STAT3 signalling induce irreversible PD-1/TIM-3 co-expression on CD8+ T cells. Lymphocyte count drops to 0.6 × 10³/μL. After round 18 viral clearance depends primarily on neutralising antibodies — making antivirals critical.', intervention: 'Remdesivir (antivirals targeting replication machinery) is most effective before round 15 when viral RNA synthesis is maximal. Nirmatrelvir-ritonavir (Paxlovid) at this stage could reduce viral burden even with T-cell dysfunction.' },
    { round: 22, title: 'Coagulopathy Peak — NET Storm', biological_explanation: 'Neutrophil extracellular trap (NET) formation peaks alongside complement C3 activation, producing a prothrombotic milieu with D-dimer 2.8 μg/mL. Platelet consumption drives thrombocytopenia (98 × 10³/μL). Microvascular thrombosis in pulmonary capillaries explains ventilation-perfusion mismatch.', intervention: 'Therapeutic anticoagulation (LMWH enoxaparin) at prophylactic-to-therapeutic escalation at round 18-20 prevents microvascular thrombosis; anti-complement therapy (avacopan) shows promise for NET-mediated damage.' },
  ],
  risk_assessment: [
    { label: 'ICU Admission Required', probability: 82, confidence: 91 },
    { label: 'Mechanical Ventilation', probability: 65, confidence: 85 },
    { label: 'Pulmonary Fibrosis (Long COVID)', probability: 48, confidence: 72 },
    { label: 'Venous Thromboembolism', probability: 58, confidence: 83 },
    { label: 'Mortality without Intervention', probability: 38, confidence: 76 },
  ],
  treatment_recommendations: [
    { rank: 1, name: 'Tocilizumab + Dexamethasone (RECOVERY Protocol)', rationale: 'Dual-pathway attack on the cytokine storm: tocilizumab blocks IL-6R to interrupt JAK-STAT3 amplification; dexamethasone dampens NF-κB-driven inflammatory gene expression while preserving residual antiviral immunity', predicted_impact: 'Combined 30-day mortality reduction: relative risk 0.61 (39% reduction) vs. supportive care alone; ICU days reduced by median 4 days', evidence_level: 'Level I — RECOVERY RCT (8162 patients), REMAP-CAP, WHO meta-analysis' },
    { rank: 2, name: 'Therapeutic Anticoagulation (Intermediate-dose LMWH)', rationale: 'Directly addresses the coagulopathic endothelial trajectory (D-dimer 2.8, thrombocytopenia) identified from round 22 onward; ACTIV-4a supports intermediate-dose heparin in non-ICU severe COVID-19', predicted_impact: 'VTE risk reduction from 58% to ~25%; improved organ support-free days; reduction in NET-mediated microvascular occlusion', evidence_level: 'Level I — ACTIV-4a / ATTACC / REMAP-CAP multi-platform RCT' },
    { rank: 3, name: 'Nirmatrelvir-Ritonavir (Paxlovid)', rationale: 'Protease inhibitor targeting SARS-CoV-2 Mpro interrupts viral replication machinery at the source; maximally effective at rounds 8-15 before T-cell exhaustion makes antiviral clearance immunologically dependent', predicted_impact: '89% relative risk reduction in hospitalisation/death (high-risk patients); viral load clearance accelerated by ~5 rounds', evidence_level: 'Level I — EPIC-HR trial (Pfizer); authorised under EUA for high-risk patients' },
  ],
  confidence_signals: [
    { finding: 'IL-6 cytokine storm threshold at round 9 (serum IL-6 48 pg/mL)', stability: 'stable' },
    { finding: 'T-cell exhaustion onset timing (round 18)', stability: 'variable', assumption: 'PD-1/TIM-3 co-expression kinetics modelled from lymphocyte count trajectory; flow cytometry data not available' },
    { finding: 'Delta variant replication kinetics (Ct 19.2 confirming high-load state)', stability: 'stable' },
    { finding: 'NET storm peak timing (round 22)', stability: 'variable', assumption: 'cfDNA/NETs not directly measured; inferred from D-dimer kinetics and NLR trajectory' },
  ],
  parallel_runs_note: '3 parallel simulations run across Alveolar Epithelium, Bronchial Lining, and Pulmonary Vasculature. Alveolar niche showed earliest cytokine storm peak (round 11); vascular niche showed most severe coagulopathy (D-dimer equivalent +3.2× baseline by round 22).',
};

// ── Export ────────────────────────────────────────────────────────────────────

export const DEMO_DATASETS: Record<string, DemoDataset> = {
  breast_cancer: {
    key: 'breast_cancer',
    label: 'HER2+ Breast Cancer',
    ontologyResult: breastCancerOntology,
    graphResult: breastCancerGraph,
    simResult: breastCancerSim,
    simReport: breastCancerReport,
  },
  diabetes: {
    key: 'diabetes',
    label: 'Type 2 Diabetes + Nephropathy',
    ontologyResult: diabetesOntology,
    graphResult: diabetesGraph,
    simResult: diabetesSim,
    simReport: diabetesReport,
  },
  covid: {
    key: 'covid',
    label: 'COVID-19 Cytokine Storm',
    ontologyResult: covidOntology,
    graphResult: covidGraph,
    simResult: covidSim,
    simReport: covidReport,
  },
};
