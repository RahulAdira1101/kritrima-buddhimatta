// Demo/sample content for the 3D landing page's interactive comparison
// slider, jargon decipherer, and scanner modal. All sample — no real report
// data ever flows through this page; the actual "Upload a report" /
// "Sign in" CTAs open the same real dialogs as the primary landing page.

export interface ComparisonCase {
  label: string;
  raw: string;
  headline: string;
  sub: string;
}

export const COMPARISON_CASES: Record<string, ComparisonCase> = {
  biopsy: {
    label: 'Biopsy (HER2+)',
    raw: 'IHC: ER+, PR-, <mark>HER2 3+ amplified</mark>. p53 sequencing reveals <mark>R175H hotspot mutation</mark>. Ki-67 proliferation score 40%. Adjacent stroma <mark>HIF-1\u03b1 positive</mark>.',
    headline: 'THE ACCELERATOR IS STUCK ON. THE BRAKE THAT NORMALLY STOPS IT IS MISSING.',
    sub: 'In plain words: the tumor cells are growing fast because of a specific protein antenna (HER2). The good news is there are precise targeted medicines built to lock onto that antenna and shut it off.',
  },
  lipid: {
    label: 'Lipid Profile',
    raw: 'Total cholesterol 248 mg/dL. <mark>LDL-C 168 mg/dL</mark>, HDL-C 38 mg/dL. Triglycerides <mark>210 mg/dL</mark>. Non-HDL cholesterol elevated.',
    headline: 'TOO MUCH OF THE "DELIVERY TRUCK" CHOLESTEROL, NOT ENOUGH OF THE "CLEANUP CREW."',
    sub: 'In plain words: LDL carries fat into artery walls and yours is running high, while HDL — the cholesterol that clears it back out — is running low. Diet, exercise, and sometimes medication can shift that balance back.',
  },
  mri: {
    label: 'Brain MRI',
    raw: 'T2/FLAIR hyperintense focus, right periventricular white matter, <mark>8mm, non-enhancing</mark>. No mass effect or midline shift. <mark>Chronic microvascular ischemic change</mark>.',
    headline: 'A SMALL, OLD SCAR FROM REDUCED BLOOD FLOW — NOT AN ACTIVE PROBLEM RIGHT NOW.',
    sub: 'In plain words: a tiny area of brain tissue once received less blood flow than it needed and left a small mark. It is not growing, not pressing on anything, and is a common finding — but worth mentioning at your next check-up.',
  },
  liver: {
    label: 'Liver Panel',
    raw: 'ALT <mark>78 U/L</mark> (H), AST <mark>65 U/L</mark> (H). Bilirubin normal. Alkaline phosphatase normal. <mark>Mild hepatocellular pattern</mark>.',
    headline: 'THE LIVER\u2019S "CHECK ENGINE LIGHT" IS ON — TWO OF ITS WORKER CELLS ARE LEAKING.',
    sub: 'In plain words: ALT and AST are enzymes that live inside liver cells; when levels rise, it usually means liver cells are mildly irritated or under strain, often from diet, alcohol, or medication. It is a signal to look closer, not a diagnosis on its own.',
  },
};

export interface JargonEntry {
  label: string;
  original: string;
  translated: string;
}

export const JARGON_ENTRIES: Record<string, JargonEntry> = {
  metastasis: {
    label: 'Metastasis',
    original: 'Metastasis / distant secondary seeding via lymphovascular invasion',
    translated: 'Cells that broke away from the original nest and tried to travel to a new neighborhood in the body.',
  },
  adjuvant: {
    label: 'Adjuvant Therapy',
    original: 'Adjuvant systemic therapy following definitive local control',
    translated: 'Extra treatment given after the main procedure, as a mop-up step to catch anything left behind.',
  },
  ischemia: {
    label: 'Microvascular Ischemia',
    original: 'Chronic microvascular ischemic change in periventricular white matter',
    translated: 'Small, older areas where tiny blood vessels did not deliver quite enough blood flow over time.',
  },
  ki67: {
    label: 'Ki-67 Score',
    original: 'Ki-67 proliferation index 40%',
    translated: 'A measure of how fast the cells are dividing — this tells the care team how quickly things are changing.',
  },
  hif1a: {
    label: 'HIF-1\u03b1 Expression',
    original: 'HIF-1\u03b1 positive stromal expression',
    translated: 'A signal the tissue is sending because it senses low oxygen nearby — like a smoke detector for oxygen levels.',
  },
};

export interface ScanSample {
  label: string;
  title: string;
  summary: string;
  story: string;
  questions: string[];
}

export const SCAN_SAMPLES: Record<string, ScanSample> = {
  biopsy: {
    label: 'Breast Pathology (HER2+)',
    title: 'Pathology & Immunohistochemistry (IHC)',
    summary: 'A growth signal inside some of your cells is stuck in the "on" position, and the usual brake is missing. There are targeted medicines designed specifically to find and disarm that exact signal.',
    story: 'One protein sits on the surface of these cells like an antenna, telling them to keep growing. Normally a brake protein keeps that in check — here, sequencing shows that brake has a fault. That combination is why the cells are dividing quickly, and it is also exactly the combination modern targeted therapies are built to interrupt.',
    questions: [
      'Am I a candidate for HER2-targeted antibody therapy?',
      'What does my Ki-67 proliferation score mean for how quickly we need to act?',
      'Will genetic testing help decide between treatment options?',
      'What are the expected side effects of the recommended regimen?',
      'How will we track whether the treatment is working?',
    ],
  },
  mri: {
    label: 'Brain MRI Neuro Scan',
    title: 'MRI Brain — Neuroradiology Report',
    summary: 'A small, old mark from a brief dip in local blood flow was found. It is not pressing on anything, not growing, and is a common finding at your age — but it is worth tracking.',
    story: 'Blood vessels in the brain are like a delivery network. A tiny stretch of that network once delivered a little less blood than the tissue wanted, and the tissue left a small scar to show for it. Because it is small, isolated, and not enhancing, it behaves like an old event rather than an active one.',
    questions: [
      'Should this be monitored with a follow-up scan, and if so when?',
      'Are there blood pressure or cholesterol targets I should focus on?',
      'Could this be related to my headaches or is it likely unrelated?',
      'Do I need a referral to a neurologist for this finding?',
      'What lifestyle changes most reduce the risk of new lesions forming?',
    ],
  },
  lipid: {
    label: 'Lipid & Cardio Profile',
    title: 'Lipid Panel — Cardiovascular Risk Screen',
    summary: 'Your "delivery" cholesterol (LDL) is running high while your "cleanup crew" cholesterol (HDL) is running low — a combination that raises long-term cardiovascular risk but responds well to change.',
    story: 'Cholesterol travels through the blood on carrier particles. LDL particles drop cholesterol off at artery walls; HDL particles pick it back up and carry it away. Right now more is being dropped off than picked up, which over years can build up as plaque. This pattern is common and very responsive to diet, exercise, and medication when needed.',
    questions: [
      'What LDL target should I aim for given my overall risk profile?',
      'Would a statin or another medication be appropriate at this stage?',
      'Which specific dietary changes would move the needle fastest?',
      'Should I be screened for other cardiovascular risk factors?',
      'How often should this panel be repeated to track progress?',
    ],
  },
};
