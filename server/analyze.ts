import Groq from "groq-sdk";

export interface Finding {
  id: string;
  parameter: string;
  value: string;
  normalRange: string;
  status: "normal" | "warning" | "critical";
  explanation: string;
  cause?: string;
  precautions: string[];
  diet: string[];
  risks: string[];
  futureAnalysis: string;
  severityTag?: string;
}

export interface AnalysisResults {
  reportType: string;
  findings: Finding[];
  patientName?: string;
  patientAge?: string;
  patientInfo?: { name?: string; age?: string; date?: string };
  reportDate?: string;
  labProvider?: string;
  referredByDoctor?: string;
  aiAccuracy?: number;
  keyInsights?: string[];
}

function calculateDeviation(value: string, normalRange: string): number {
  const num = parseFloat(value.replace(/[^\d.-]/g, ""));
  if (isNaN(num)) return 0;
  const range = normalRange.match(/([\d.]+)\s*-\s*([\d.]+)/);
  if (range) {
    const mid = (parseFloat(range[1]) + parseFloat(range[2])) / 2;
    return Math.abs(((num - mid) / mid) * 100);
  }
  const single = normalRange.match(/[<>]?\s*([\d.]+)/);
  if (single) {
    const ref = parseFloat(single[1]);
    return Math.abs(((num - ref) / ref) * 100);
  }
  return 0;
}

function calculateSeverityTag(value: string, normalRange: string, status: string): string {
  if (status === "normal") {
    const dev = calculateDeviation(value, normalRange);
    if (dev <= 5) return "optimal";
    if (dev <= 10) return "normal";
    return "average";
  }
  if (status === "warning") {
    return calculateDeviation(value, normalRange) <= 20 ? "average" : "below_line";
  }
  return "danger";
}

function generateInsights(findings: Finding[]): string[] {
  const insights: string[] = [];
  const critical = findings.filter((f) => f.status === "critical");
  const warning = findings.filter((f) => f.status === "warning");
  if (critical.length > 0) insights.push(`Critical attention needed: ${critical.map((f) => f.parameter).join(", ")}`);
  if (warning.length > 0) insights.push(`Monitor closely: ${warning.slice(0, 2).map((f) => f.parameter).join(", ")}`);
  const danger = findings.filter((f) => f.severityTag === "danger");
  if (danger.length > 0) insights.push(`${danger.length} parameter(s) require immediate medical attention`);
  const normal = findings.filter((f) => f.status === "normal").length;
  if (normal > 0) insights.push(`${normal} parameter(s) within normal range`);
  return insights.slice(0, 5);
}

function preprocessText(text: string): string {
  let processed = text.replace(/\s+/g, " ");
  processed = processed.replace(/_{3,}|={3,}|-{3,}|\*{3,}/g, "");
  const patterns = [/page \d+ of \d+/gi, /printed on:.*/gi, /confidential.*/gi, /©.*rights reserved/gi, /www\.\S+/gi, /https?:\/\/\S+/gi];
  patterns.forEach((p) => (processed = processed.replace(p, "")));
  const lines = processed.split("\n").filter((l) => l.trim().length > 5);
  processed = [...new Set(lines)].join("\n").replace(/\n{3,}/g, "\n\n");
  if (processed.length > 10000) {
    processed = processed.slice(0, 10000);
  }
  return processed.trim();
}

export async function analyzeMedicalReport(
  extractedText: string,
  fileType: string,
  isImageBased: boolean,
  preferredLanguage: string = "English"
): Promise<AnalysisResults> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("Groq API key not configured");

  const openai = new Groq({ apiKey });
  const processedText = preprocessText(extractedText);
  const targetLanguage = preferredLanguage || "English";
  const languageInstruction =
    targetLanguage !== "English"
      ? `\n\nCRITICAL LANGUAGE REQUIREMENT: Translate ALL explanations, causes, precautions, diet recommendations, risks, and future analysis into ${targetLanguage}. Keep medical terms accurate.`
      : "";

  const ocrNote = isImageBased
    ? `\n\nOCR DOCUMENT NOTE: This text was extracted via OCR from a scanned/photographed medical document. It may contain:
- Character substitution errors (e.g., '0' vs 'O', 'l' vs '1', 'rn' vs 'm')
- Merged or split words due to scanner artifacts
- Missing punctuation or irregular spacing
- Partial words or incomplete lines at page edges
INSTRUCTION: Reconstruct the intended medical content intelligently. Use your knowledge of standard medical terminology, lab values, and report formats to interpret ambiguous text. Do NOT discard any section — attempt to extract every finding even if the text is imperfect.`
    : '';

  const systemPrompt = `You are a highly experienced medical report analyzer with expertise in interpreting all types of medical documents including handwritten, scanned, low-quality, and printed reports. Your job is to extract EVERY SINGLE finding from the report — do not skip or summarize any organ, test, or section.${languageInstruction}${ocrNote}

CRITICAL INSTRUCTIONS:

1. Extract patient details from the report header:
   - Patient name, age, report date, lab/clinic name, referring doctor
   - If OCR text is unclear, make your best inference based on context and common formats

2. COMPREHENSIVELY extract ALL findings. For a multi-organ report (ultrasound, CT scan, MRI, full body checkup), you MUST include a separate finding entry for EVERY organ/region examined, including:
   - All organs with normal findings (e.g. "Gallbladder - Normal", "Spleen - Normal")
   - All organs with abnormal findings with full detail
   - All blood/urine test parameters (even if partially readable)
   - All imaging findings (each organ separately)
   - Do NOT combine multiple organs into one finding
   - Do NOT skip organs just because they are normal
   - For scanned reports: if a value looks corrupted (e.g., "1O" instead of "10"), correct it and use the most likely medical value

3. For EACH finding provide:
   - parameter: organ/test name (e.g. "Liver", "Right Kidney", "Hemoglobin")
   - value: measured finding or observed value with units (correct OCR errors intelligently)
   - normalRange: expected normal value or appearance
   - status: "normal", "warning", or "critical"
   - explanation: 1-2 plain-language sentences explaining what this means for the patient
   - cause: 1-2 sentences explaining WHY or HOW this condition typically develops (root cause/origin)
   - precautions: 3 practical precautions the patient should take
   - diet: 3 specific dietary recommendations for this condition
   - risks: 3 potential risks if left untreated
   - futureAnalysis: 2-sentence future outlook for this parameter

4. Determine report type (Ultrasound, Blood Test, CT Scan, MRI, etc.)
5. If the document is a handwritten or low-quality scan, still extract as much as possible — do not return empty findings

Return ONLY valid JSON in this exact format:
{
  "reportType": "Abdominal Ultrasound",
  "patientName": "Full Name",
  "patientAge": "XX years",
  "reportDate": "YYYY-MM-DD",
  "labProvider": "Lab/Clinic Name",
  "referredByDoctor": "Doctor Name",
  "findings": [
    {
      "parameter": "Liver",
      "value": "Mildly enlarged (14.8 cm) with increased echogenicity",
      "normalRange": "Normal size (up to 15 cm) and echogenicity",
      "status": "warning",
      "explanation": "The liver is slightly enlarged and shows signs of fatty infiltration.",
      "cause": "Fatty liver typically develops due to excess fat accumulation from high-calorie diets, obesity, alcohol consumption, or metabolic conditions like diabetes.",
      "precautions": ["Avoid alcohol", "Exercise regularly", "Monitor liver enzymes"],
      "diet": ["Reduce fatty foods", "Increase vegetables", "Stay hydrated"],
      "risks": ["Progression to cirrhosis", "Liver failure", "Impaired liver function"],
      "futureAnalysis": "Regular follow-up recommended. Lifestyle changes can reverse early fatty liver."
    }
  ]
}`;

  const completion = await openai.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: `Analyze this medical report comprehensively. Extract EVERY finding for EVERY organ/parameter mentioned:\n\n${processedText}\n\nReturn only valid JSON. Include all organs/parameters, even normal ones.` },
    ],
    temperature: 0.1,
    max_tokens: isImageBased ? 6000 : 4000,
    response_format: { type: "json_object" },
  });

  const analysisText = completion.choices[0]?.message?.content;
  if (!analysisText) throw new Error("No response from Groq");

  const analysisData = JSON.parse(analysisText);

  const findings: Finding[] = (analysisData.findings || []).map((f: any, i: number) => {
    const finding: Finding = {
      id: String(i + 1),
      parameter: f.parameter || "Unknown",
      value: f.value || "N/A",
      normalRange: f.normalRange || "N/A",
      status: f.status || "normal",
      explanation: f.explanation || "",
      cause: f.cause || "",
      precautions: Array.isArray(f.precautions) ? f.precautions.slice(0, 3) : [],
      diet: Array.isArray(f.diet) ? f.diet.slice(0, 3) : [],
      risks: Array.isArray(f.risks) ? f.risks.slice(0, 3) : [],
      futureAnalysis: f.futureAnalysis || "",
      severityTag: calculateSeverityTag(f.value, f.normalRange, f.status),
    };
    return finding;
  });

  const totalParams = findings.length;
  const extractedParams = findings.filter((f) => f.value !== "N/A").length;
  const aiAccuracy = totalParams > 0 ? Math.round((extractedParams / totalParams) * 100) : 85;

  return {
    reportType: analysisData.reportType || "Medical Report",
    patientName: analysisData.patientName || "Patient",
    patientAge: analysisData.patientAge || "Not specified",
    reportDate: analysisData.reportDate || new Date().toISOString().split("T")[0],
    labProvider: analysisData.labProvider || "Medical Laboratory",
    referredByDoctor: analysisData.referredByDoctor || "Not specified",
    patientInfo: {
      name: analysisData.patientName || "Patient",
      age: analysisData.patientAge || "Not specified",
      date: new Date().toLocaleDateString(),
    },
    findings,
    aiAccuracy,
    keyInsights: generateInsights(findings),
  };
}
