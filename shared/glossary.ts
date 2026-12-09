/**
 * Canonical glossary of common radiology, spine, and lab terms with
 * one-sentence plain-English definitions for patients.
 *
 * This file is the single source of truth shared by both the server
 * (server/findings/glossary.ts) and the React client
 * (src/components/findings/glossary.ts).  Neither of those files
 * duplicates the data — they simply re-export from here.
 *
 * Grow this table gradually as new jargon terms are encountered in
 * real reports — same pattern as TEST_META in server/lib/testMeta.ts.
 *
 * IMPORTANT: Keep the `term` values lower-cased; the client-side
 * annotation helper matches case-insensitively and looks up by
 * lower-case key.
 */

export interface GlossaryEntry {
  /** Lower-cased term as it appears in radiology/lab reports. */
  term: string;
  /** One-sentence plain-English definition, no jargon. */
  definition: string;
}

export const GLOSSARY: GlossaryEntry[] = [
  // ── Spine / disc ─────────────────────────────────────────────────────────
  {
    term: "thecal sac",
    definition:
      "The fluid-filled membrane that wraps around the spinal cord — like a protective sleeve of liquid running down the spine.",
  },
  {
    term: "annular tear",
    definition:
      "A small crack in the tough outer ring of a spinal disc — the ring that normally keeps the soft, gel-like centre from leaking out.",
  },
  {
    term: "annular fissure",
    definition:
      "A split or crack in the outer wall of a spinal disc, similar to an annular tear — the wall that normally holds the disc's soft core in place.",
  },
  {
    term: "lateral recess",
    definition:
      "The narrow bony channel on each side of the spinal canal through which nerve roots pass before they exit the spine.",
  },
  {
    term: "neural foramen",
    definition:
      "The small opening between adjacent vertebrae through which a nerve root exits the spinal canal — like a doorway for each nerve.",
  },
  {
    term: "foraminal stenosis",
    definition:
      "Narrowing of the opening (neural foramen) through which a nerve exits the spine, which can press on the nerve and cause pain or numbness.",
  },
  {
    term: "disc bulge",
    definition:
      "When the outer wall of a spinal disc pushes outward beyond its normal boundary — like a burger patty that's wider than the bun.",
  },
  {
    term: "disc herniation",
    definition:
      "When the soft inner core of a spinal disc pushes through a tear in the outer wall and can press on nearby nerves.",
  },
  {
    term: "disc extrusion",
    definition:
      "A more severe form of disc herniation where the inner material has fully broken through the outer wall and is sitting loose near the nerve.",
  },
  {
    term: "disc protrusion",
    definition:
      "When the disc's soft inner material pushes outward through a weak spot in the outer wall but is still contained — a smaller, early-stage herniation.",
  },
  {
    term: "osteophyte",
    definition:
      "A bony spur — a small extra growth of bone that can form along the edge of a joint or vertebra, sometimes pressing on nearby nerves.",
  },
  {
    term: "spondylosis",
    definition:
      "Age-related wear and degeneration of the spine — the equivalent of 'arthritis of the spine', involving thinning discs and bony changes.",
  },
  {
    term: "spondylolisthesis",
    definition:
      "When one vertebra slips forward or backward on the vertebra below it — like one block in a stack sliding slightly out of line.",
  },
  {
    term: "facet joint",
    definition:
      "The small joints at the back of each vertebra that link adjacent vertebrae together — they guide spinal movement and can develop arthritis.",
  },
  {
    term: "facet arthropathy",
    definition:
      "Arthritis (wear and degeneration) of the small facet joints at the back of the spine — can cause local back pain and stiffness.",
  },
  {
    term: "ligamentum flavum",
    definition:
      "A tough, elastic ligament that runs along the inside of the spinal canal. When it thickens with age, it can narrow the canal and press on the spinal cord.",
  },
  {
    term: "ligamentum flavum hypertrophy",
    definition:
      "Thickening of the ligamentum flavum ligament inside the spinal canal — this thickening can reduce the space for the spinal cord or nerves.",
  },
  {
    term: "spinal stenosis",
    definition:
      "Narrowing of the spinal canal — the bony tunnel that the spinal cord runs through — which can squeeze the cord or the nerves inside it.",
  },
  {
    term: "cord compression",
    definition:
      "Pressure on the spinal cord itself (not just the nerve roots), which can affect movement or sensation in the limbs.",
  },
  {
    term: "nerve root compression",
    definition:
      "Pressure on one of the nerve roots that branch off the spinal cord — commonly causes shooting pain, tingling, or weakness in an arm or leg.",
  },
  {
    term: "traversing nerve root",
    definition:
      "A nerve root that is currently passing through the spinal canal on its way to the exit point — it can be pressed on by a bulging disc from the side.",
  },
  {
    term: "exiting nerve root",
    definition:
      "A nerve root that is leaving the spinal canal through the foramen (the bony opening) at a particular vertebral level.",
  },
  {
    term: "cauda equina",
    definition:
      "The bundle of nerve roots in the lower spinal canal (below where the spinal cord ends) — they look like a horse's tail and control the legs, bladder, and bowel.",
  },
  {
    term: "myelopathy",
    definition:
      "Damage or dysfunction of the spinal cord itself — can cause weakness, numbness, or coordination problems that originate in the spine rather than the brain.",
  },
  {
    term: "radiculopathy",
    definition:
      "Symptoms (pain, tingling, numbness, or weakness) caused by a pinched or irritated nerve root in the spine — sciatica is one example.",
  },
  {
    term: "end plate",
    definition:
      "The thin layer of cartilage and bone at the top and bottom of each vertebra where the disc attaches — can develop changes with age or injury.",
  },
  {
    term: "modic changes",
    definition:
      "Changes visible on MRI in the bone just above and below a spinal disc — they indicate inflammation or degeneration at the disc-vertebra junction.",
  },
  {
    term: "schmorl's node",
    definition:
      "A small indentation where disc material has pushed up into the vertebra above or below it — usually an incidental finding that doesn't cause symptoms.",
  },
  // ── General imaging ───────────────────────────────────────────────────────
  {
    term: "effusion",
    definition:
      "Excess fluid collecting inside a joint or around an organ — for example, a knee effusion means more fluid than normal in the knee joint.",
  },
  {
    term: "edema",
    definition:
      "Swelling caused by fluid building up in tissue — can be seen in joints, organs, or soft tissue on an MRI or ultrasound.",
  },
  {
    term: "marrow edema",
    definition:
      "Swelling and excess fluid inside the spongy bone — often a sign of inflammation, injury, or early arthritis in that bone.",
  },
  {
    term: "signal intensity",
    definition:
      "How bright or dark a structure appears on an MRI image — different intensities help identify fluid, fat, scar tissue, and other types of tissue.",
  },
  {
    term: "hyperintense",
    definition:
      "Appearing unusually bright on an MRI image — often indicates fluid, inflammation, or fat, depending on the MRI type.",
  },
  {
    term: "hypointense",
    definition:
      "Appearing unusually dark on an MRI image — often indicates dense bone, scar tissue, or calcification.",
  },
  {
    term: "t1",
    definition:
      "A type of MRI scan setting (T1-weighted) where fat appears bright and fluid appears dark — good for showing anatomy.",
  },
  {
    term: "t2",
    definition:
      "A type of MRI scan setting (T2-weighted) where fluid appears bright — good for spotting inflammation, tears, and swelling.",
  },
  {
    term: "flair",
    definition:
      "A special MRI technique that suppresses fluid signal to make other abnormalities — such as lesions or swelling in brain tissue — easier to see.",
  },
  {
    term: "contrast enhancement",
    definition:
      "An area that lights up brighter on MRI after an injection of contrast dye — typically indicates active inflammation, a tumour, or increased blood flow.",
  },
  {
    term: "calcification",
    definition:
      "Deposits of calcium that have hardened inside soft tissue — like tiny flecks of chalk visible on imaging, often harmless but sometimes meaningful.",
  },
  {
    term: "sclerosis",
    definition:
      "Hardening or thickening of tissue — in bone, it means the bone has become denser than normal, which can be a sign of long-term stress or healing.",
  },
  {
    term: "lytic lesion",
    definition:
      "An area where bone has been eaten away or dissolved, appearing as a dark hole on imaging — can be caused by infection, a cyst, or (rarely) a tumour.",
  },
  {
    term: "cortical bone",
    definition:
      "The hard, dense outer shell of a bone — like the crust around the soft interior.",
  },
  {
    term: "trabecular bone",
    definition:
      "The spongy, lattice-like inner part of a bone — lighter and more porous than the hard outer shell.",
  },
  // ── Joints & soft tissue ─────────────────────────────────────────────────
  {
    term: "meniscus",
    definition:
      "The C-shaped cartilage cushion in the knee joint — there are two per knee, acting as shock absorbers between the thigh bone and shin bone.",
  },
  {
    term: "meniscal tear",
    definition:
      "A tear in the C-shaped cartilage cushion (meniscus) of the knee — can cause pain, swelling, or the knee catching or locking.",
  },
  {
    term: "rotator cuff",
    definition:
      "The group of four muscles and their tendons that hold the shoulder joint together and allow arm rotation — commonly injured in falls or repetitive overhead work.",
  },
  {
    term: "rotator cuff tear",
    definition:
      "A tear in one of the four tendons that wrap around the shoulder joint — can range from a small partial tear to a complete through-and-through rupture.",
  },
  {
    term: "labrum",
    definition:
      "The ring of cartilage around the rim of a ball-and-socket joint (shoulder or hip) that deepens the socket and keeps the joint stable.",
  },
  {
    term: "labral tear",
    definition:
      "A tear in the cartilage rim (labrum) of the shoulder or hip joint — can cause pain, clicking, or instability in the joint.",
  },
  {
    term: "chondromalacia",
    definition:
      "Softening and breakdown of the cartilage covering a joint surface — often occurs on the underside of the kneecap and causes anterior knee pain.",
  },
  {
    term: "synovitis",
    definition:
      "Inflammation of the inner lining of a joint (the synovium) — causes swelling, warmth, and pain in the affected joint.",
  },
  // ── Abdomen / pelvis ─────────────────────────────────────────────────────
  {
    term: "hepatomegaly",
    definition:
      "An enlarged liver — larger than the normal size range for an adult.",
  },
  {
    term: "splenomegaly",
    definition:
      "An enlarged spleen — larger than the normal size range, which can occur with infections, blood disorders, or liver disease.",
  },
  {
    term: "echogenicity",
    definition:
      "How strongly a tissue reflects ultrasound waves — higher echogenicity means it appears brighter on ultrasound, often indicating fat or dense tissue.",
  },
  {
    term: "hyperechoic",
    definition:
      "Appearing brighter than the surrounding tissue on ultrasound — often indicates fat, calcium, or fibrous tissue.",
  },
  {
    term: "hypoechoic",
    definition:
      "Appearing darker than the surrounding tissue on ultrasound — often indicates fluid or a soft-tissue mass.",
  },
  {
    term: "isoechoic",
    definition:
      "Having the same brightness as the surrounding tissue on ultrasound — making it blend in and sometimes harder to distinguish.",
  },
  {
    term: "cholelithiasis",
    definition:
      "Gallstones — solid deposits that form in the gallbladder from bile components, sometimes causing pain if they block a bile duct.",
  },
  {
    term: "nephrolithiasis",
    definition:
      "Kidney stones — hard mineral deposits that form in the kidney and can cause severe pain when passing through the urinary tract.",
  },
  {
    term: "hydronephrosis",
    definition:
      "Swelling of a kidney caused by a backup of urine — usually because a blockage (such as a kidney stone) is preventing urine from draining normally.",
  },
  {
    term: "aortic ectasia",
    definition:
      "Mild widening of the aorta (the main artery from the heart) — less severe than an aneurysm, but worth monitoring.",
  },
  // ── Chest / lungs ─────────────────────────────────────────────────────────
  {
    term: "consolidation",
    definition:
      "An area of lung where air has been replaced by fluid, pus, or tissue — on imaging it appears as a dense, cloud-like patch and is typically seen in pneumonia.",
  },
  {
    term: "ground-glass opacity",
    definition:
      "A hazy, semi-transparent area on a lung CT scan — like looking through frosted glass — indicating partial filling of air sacs, often from inflammation or early infection.",
  },
  {
    term: "pleural effusion",
    definition:
      "Fluid collecting in the space between the lung and the chest wall — can make it harder to breathe deeply.",
  },
  {
    term: "pneumothorax",
    definition:
      "Air that has leaked into the space between the lung and the chest wall, causing the lung to partially or fully collapse.",
  },
  {
    term: "atelectasis",
    definition:
      "A partial collapse or closure of part of a lung — can happen after surgery, with an airway blockage, or simply from lying still for a long time.",
  },
  {
    term: "cardiomegaly",
    definition:
      "An enlarged heart — larger than the normal size on a chest X-ray or scan.",
  },
  // ── Lab / blood terms ─────────────────────────────────────────────────────
  {
    term: "haemolysis",
    definition:
      "Breakdown of red blood cells — when it happens inside the body it can cause anaemia; when it happens in the blood sample tube it can make some lab results appear falsely abnormal.",
  },
  {
    term: "haematocrit",
    definition:
      "The percentage of your blood volume that is made up of red blood cells — a low value suggests anaemia.",
  },
  {
    term: "mcv",
    definition:
      "Mean corpuscular volume — the average size of your red blood cells. Low MCV often suggests iron deficiency; high MCV can indicate a B12 or folate deficiency.",
  },
  {
    term: "mch",
    definition:
      "Mean corpuscular haemoglobin — the average amount of haemoglobin (oxygen-carrying protein) inside each red blood cell.",
  },
  {
    term: "rdw",
    definition:
      "Red cell distribution width — how much the size of your red blood cells varies. A high RDW means they vary a lot, which can indicate certain types of anaemia.",
  },
  {
    term: "neutrophilia",
    definition:
      "A higher-than-normal number of neutrophils (a type of white blood cell) in the blood — often seen with bacterial infections or inflammation.",
  },
  {
    term: "lymphocytosis",
    definition:
      "A higher-than-normal number of lymphocytes (a type of white blood cell) — commonly seen with viral infections.",
  },
  {
    term: "thrombocytopenia",
    definition:
      "A lower-than-normal platelet count — platelets are the tiny cells that help blood clot, so a low count can increase bleeding risk.",
  },
  {
    term: "esr",
    definition:
      "Erythrocyte sedimentation rate — a blood test that measures how quickly red blood cells settle to the bottom of a tube; a high rate indicates inflammation somewhere in the body.",
  },
  {
    term: "crp",
    definition:
      "C-reactive protein — a protein produced by the liver in response to inflammation; a raised level indicates active inflammation or infection.",
  },
  {
    term: "egfr",
    definition:
      "Estimated glomerular filtration rate — a calculation that estimates how well the kidneys are filtering waste from the blood; lower values indicate reduced kidney function.",
  },
  {
    term: "bun",
    definition:
      "Blood urea nitrogen — measures urea (a waste product) in the blood; elevated levels can indicate the kidneys are not filtering waste efficiently.",
  },
  {
    term: "alt",
    definition:
      "Alanine aminotransferase — an enzyme found mainly in liver cells; a raised level suggests liver cells may be damaged or inflamed.",
  },
  {
    term: "ast",
    definition:
      "Aspartate aminotransferase — an enzyme found in liver, heart, and muscle cells; elevated levels can indicate liver damage, muscle injury, or heart muscle damage.",
  },
  {
    term: "alkaline phosphatase",
    definition:
      "An enzyme found in the liver, bones, and other tissues; a raised level can indicate liver or bone disease.",
  },
  {
    term: "bilirubin",
    definition:
      "A yellow substance produced when old red blood cells break down; high levels cause jaundice (yellowing of skin and eyes) and can indicate liver problems.",
  },
  {
    term: "albumin",
    definition:
      "The main protein in blood, made by the liver; low levels can indicate liver disease, kidney disease, or malnutrition.",
  },
  {
    term: "troponin",
    definition:
      "A protein released from heart muscle when it is damaged; elevated troponin is a key marker used to diagnose heart attacks.",
  },
  {
    term: "tsh",
    definition:
      "Thyroid-stimulating hormone — made by the pituitary gland to control the thyroid; a high TSH suggests an underactive thyroid, a low TSH suggests an overactive thyroid.",
  },
  {
    term: "ft4",
    definition:
      "Free thyroxine — the active thyroid hormone circulating in the blood; measured alongside TSH to assess thyroid function.",
  },
  {
    term: "ft3",
    definition:
      "Free triiodothyronine — the most active form of thyroid hormone; measured when more detail on thyroid function is needed.",
  },
  {
    term: "hba1c",
    definition:
      "Haemoglobin A1c — reflects your average blood-sugar level over the past 2–3 months; used to diagnose or monitor diabetes.",
  },
  {
    term: "ldl",
    definition:
      "Low-density lipoprotein — often called 'bad' cholesterol; high levels increase the risk of plaque building up in arteries.",
  },
  {
    term: "hdl",
    definition:
      "High-density lipoprotein — often called 'good' cholesterol; it helps carry cholesterol away from arteries to the liver for disposal.",
  },
  {
    term: "triglycerides",
    definition:
      "Fats (lipids) in the blood derived from calories the body doesn't use immediately; high levels raise the risk of heart and pancreas disease.",
  },
  {
    term: "vldl",
    definition:
      "Very-low-density lipoprotein — a type of fat-carrying particle made by the liver; elevated levels contribute to artery plaque build-up.",
  },
  {
    term: "uric acid",
    definition:
      "A waste product from breaking down purines (found in many foods); high levels can cause gout — painful uric-acid crystals depositing in joints.",
  },
  {
    term: "ferritin",
    definition:
      "A protein that stores iron in cells; blood ferritin levels are the most accurate way to check body iron stores — low means iron deficiency, very high can indicate inflammation or iron overload.",
  },
  {
    term: "serum iron",
    definition:
      "The amount of iron currently circulating in the blood (not stored); measured alongside ferritin and transferrin to assess iron status.",
  },
  {
    term: "transferrin saturation",
    definition:
      "The percentage of the iron-carrying protein (transferrin) that is loaded with iron; helps distinguish iron-deficiency anaemia from other types.",
  },
  {
    term: "vitamin d",
    definition:
      "A fat-soluble vitamin important for bone strength and immune function; deficiency is very common, especially in people with limited sun exposure.",
  },
  {
    term: "vitamin b12",
    definition:
      "A vitamin essential for nerve function and red blood cell production; deficiency can cause anaemia and nerve damage, and is common in vegetarians or vegans.",
  },
  {
    term: "folate",
    definition:
      "A B-vitamin needed to make red blood cells and DNA; deficiency causes a type of anaemia and is especially important during pregnancy.",
  },
];

/**
 * Pre-built lookup map: lower-cased term → definition.
 * Import this in components for O(1) definition lookups.
 */
export const GLOSSARY_MAP: Map<string, string> = new Map(
  GLOSSARY.map((e) => [e.term.toLowerCase(), e.definition]),
);
