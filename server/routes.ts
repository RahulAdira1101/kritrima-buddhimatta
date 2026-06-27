import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import bcrypt from "bcryptjs";
import { analyzeMedicalReport } from "./analyze.js";
import {
  saveHealthReport,
  saveReportFindings,
  getHealthReports,
  getHealthReportsByEmail,
  getHealthReportById,
  deleteHealthReport,
  createAppointment,
  getAppointments,
  updateAppointmentStatus,
  emailExists,
  createPasswordResetToken,
  getPasswordResetToken,
  markTokenUsed,
  updatePasswordHashForEmail,
} from "./storage.js";
import { sendPasswordResetEmail, sendFollowUpReminderEmail } from "./email.js";
import { insertAppointmentSchema } from "../shared/schema.js";

const router = express.Router();

const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${unique}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "image/heic", "image/heif", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("File type not allowed"));
    }
  },
});

router.post("/upload", upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }
  const fileUrl = `/api/files/${req.file.filename}`;
  res.json({ success: true, fileUrl, filePath: req.file.filename, fileName: req.file.originalname });
});

router.get("/files/:filename", (req, res) => {
  const filePath = path.join(uploadsDir, req.params.filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found" });
  }
  res.sendFile(filePath);
});

router.post("/analyze", async (req, res) => {
  const { extractedText, fileType, isImageBased, preferredLanguage } = req.body;
  console.log("\n===== /api/analyze REQUEST =====");
  console.log("fileType:", fileType);
  console.log("isImageBased:", isImageBased);
  console.log("preferredLanguage:", preferredLanguage);
  console.log("extractedText length:", extractedText?.length);
  console.log("extractedText (first 500 chars):", extractedText?.substring(0, 500));
  console.log("================================\n");
  if (!extractedText?.trim()) {
    return res.status(400).json({ error: "No text content provided" });
  }
  try {
    const results = await analyzeMedicalReport(extractedText, fileType, isImageBased, preferredLanguage);
    console.log("\n===== /api/analyze RESPONSE =====");
    console.log("reportType:", results.reportType);
    console.log("patientName:", results.patientName);
    console.log("findings count:", results.findings?.length);
    console.log("findings:", JSON.stringify(results.findings, null, 2));
    console.log("=================================\n");
    res.json(results);
  } catch (error) {
    console.error("Analysis error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to analyze report" });
  }
});

router.post("/diet-chart", async (req, res) => {
  const { findings, patientName, patientAge, reportType } = req.body;
  const apiKey = process.env.OPENAI_API_KEY_V1;
  if (!apiKey) return res.status(500).json({ error: "OpenAI API key not configured" });
  if (!findings || !Array.isArray(findings) || findings.length === 0) {
    return res.status(400).json({ error: "No findings provided" });
  }

  try {
    const OpenAI = (await import("openai")).default;
    const openai = new OpenAI({ apiKey });

    const findingSummary = findings.map((f: any) =>
      `${f.parameter}: ${f.value} (${f.status}) — ${f.explanation}`
    ).join('\n');

    const systemPrompt = `You are a clinical nutritionist and dietitian with 20+ years of experience designing therapeutic diet plans based on medical reports. Create a comprehensive, professional, doctor-approved diet chart.

The diet chart must:
- Be medically appropriate for the specific conditions found in the report
- Be practical and achievable for everyday life
- Include specific food items (not vague like "vegetables")
- Specify exact quantities/portions where possible
- Be structured as a daily meal plan with exact timings
- Address both the medical conditions AND general wellbeing
- Include South Asian/Indian food options where applicable

Return ONLY valid JSON in this exact format:
{
  "overview": "Brief 2-3 sentence overview of the dietary goals based on the conditions",
  "duration": "Recommended duration (e.g., '8-12 weeks, then reassess')",
  "dailyCalories": "Target caloric range (e.g., '1800-2200 kcal')",
  "waterIntake": "Daily water/fluid recommendation",
  "meals": {
    "earlyMorning": {
      "time": "6:00-7:00 AM",
      "foods": ["Item 1 with portion", "Item 2 with portion"],
      "notes": "Optional tip for this meal"
    },
    "breakfast": {
      "time": "8:00-9:00 AM",
      "foods": ["Item 1 with portion", "Item 2 with portion", "Item 3 with portion"],
      "notes": "Optional tip"
    },
    "midMorning": {
      "time": "11:00-11:30 AM",
      "foods": ["Item 1 with portion", "Item 2 with portion"],
      "notes": "Optional tip"
    },
    "lunch": {
      "time": "1:00-2:00 PM",
      "foods": ["Item 1 with portion", "Item 2 with portion", "Item 3 with portion", "Item 4 with portion"],
      "notes": "Optional tip"
    },
    "eveningSnack": {
      "time": "4:30-5:30 PM",
      "foods": ["Item 1 with portion", "Item 2 with portion"],
      "notes": "Optional tip"
    },
    "dinner": {
      "time": "7:00-8:00 PM",
      "foods": ["Item 1 with portion", "Item 2 with portion", "Item 3 with portion"],
      "notes": "Optional tip"
    }
  },
  "avoidFoods": ["Food 1 — reason", "Food 2 — reason", "Food 3 — reason", "Food 4 — reason", "Food 5 — reason"],
  "supplements": ["Supplement 1 with dose — reason", "Supplement 2 with dose — reason"],
  "specialNotes": ["Specific medical dietary note 1", "Specific medical dietary note 2", "Specific medical dietary note 3"]
}`;

    const completion = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Patient: ${patientName || 'Patient'}, Age: ${patientAge || 'Not specified'}, Report Type: ${reportType || 'Medical Report'}\n\nMedical Findings:\n${findingSummary}\n\nCreate a comprehensive therapeutic diet chart tailored to these specific medical conditions. Return only valid JSON.`
        }
      ],
      temperature: 0.2,
      max_tokens: 2500,
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return res.status(500).json({ error: "No response from OpenAI" });

    const dietChart = JSON.parse(content);
    res.json(dietChart);
  } catch (error) {
    console.error("Diet chart error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to generate diet chart" });
  }
});

router.post("/translate", async (req, res) => {
  const { findings, keyInsights, overviewSubtitle, targetLanguage } = req.body;
  const apiKey = process.env.OPENAI_API_KEY_V1;
  if (!apiKey) return res.status(500).json({ error: "OpenAI API key not configured" });
  if (!targetLanguage) return res.status(400).json({ error: "targetLanguage is required" });
  if (!findings || !Array.isArray(findings)) return res.status(400).json({ error: "findings array is required" });

  try {
    const OpenAI = (await import("openai")).default;
    const openai = new OpenAI({ apiKey });

    const translatableData = {
      overviewSubtitle: overviewSubtitle || "",
      keyInsights: keyInsights || [],
      ui: {
        analysisOverview: "Analysis Overview",
        keyInsightsTitle: "Key Insights",
        summary: "Summary",
        normal: "Normal",
        needsAttention: "Needs Attention",
        critical: "Critical",
        clickToFilter: "Click to filter",
        clearFilter: "Clear Filter",
        detailedAnalysis: "Detailed Analysis",
        noResults: "No results found for this filter.",
        yourValue: "Your Value",
        normalRange: "Normal Range",
        visualAnalysis: "Visual Analysis",
        precautions: "Precautions to Take",
        dietary: "Dietary Recommendations",
        fullDietChart: "Full Diet Chart",
        risks: "Potential Risks if Untreated",
        futureOutlook: "AI-Powered Future Outlook",
        generatingAnalysis: "Generating personalized analysis...",
        showMore: "Show More",
        showLess: "Show Less",
        whyHappens: "Why does this happen?",
        recommendedConsultation: "Recommended Medical Consultation",
        referredByDoctor: "Your Referring Doctor",
        signOut: "Sign Out",
        patient: "Patient",
        age: "Age",
        lab: "Lab",
        reportDate: "Report Date",
        analysisDate: "Analysis Date",
        referredBy: "Referred By",
        aiAccuracy: "AI Accuracy",
        accuracy: "Accuracy",
        results: "Results",
        backToEnglish: "Back to English",
        reportNowIn: "Report is now displayed in",
        referredByPrefix: "Referred by",
        followUpSpecialists: "Follow up with the specialists below based on your findings.",
        basedOnReport: "Based on your report findings, we recommend the following specialists:",
      },
      findings: findings.map((f: any) => ({
        id: f.id,
        explanation: f.explanation || "",
        cause: f.cause || "",
        precautions: f.precautions || [],
        diet: f.diet || [],
        risks: f.risks || [],
        futureAnalysis: f.futureAnalysis || "",
      })),
    };

    const systemPrompt = `You are a professional medical translator. Translate the following medical report content from English into ${targetLanguage}.

Rules:
- Translate ALL string values faithfully and accurately — this includes UI labels, section headings, button text, and medical content
- Keep all JSON keys exactly as they are (do not translate key names)
- Do NOT translate medical parameter names, numeric values, measurement units, or proper nouns (patient names, hospital names, drug names, "HbA1c", etc.)
- Maintain the exact same JSON structure
- Use clear, natural language appropriate for patients
- Preserve the helpful and informative tone throughout

Return ONLY the translated JSON with the exact same structure.`;

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Translate everything to ${targetLanguage}:\n\n${JSON.stringify(translatableData, null, 2)}` },
      ],
      temperature: 0.1,
      max_tokens: 5000,
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return res.status(500).json({ error: "No response from OpenAI" });

    const translated = JSON.parse(content);
    res.json(translated);
  } catch (error) {
    console.error("Translation error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to translate" });
  }
});

router.get("/users/exists", async (req, res) => {
  try {
    const email = (req.query.email as string || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "email query param is required" });
    const exists = await emailExists(email);
    res.json({ exists });
  } catch (error) {
    console.error("users/exists error:", error);
    res.status(500).json({ error: "Failed to check email" });
  }
});

router.post("/reports", async (req, res) => {
  try {
    const { fileName, fileType, fileUrl, analysisData, userData } = req.body;

    if (userData?.email) {
      const exists = await emailExists(userData.email);
      if (exists) {
        return res.status(409).json({ error: "EMAIL_EXISTS" });
      }
    }

    // Sanitize report_date: must be a valid date string or null
    let reportDate: string | null = null;
    if (analysisData.reportDate && analysisData.reportDate !== "Not Available") {
      const parsed = new Date(analysisData.reportDate);
      if (!isNaN(parsed.getTime())) {
        reportDate = parsed.toISOString().split("T")[0];
      }
    }

    const report = await saveHealthReport({
      id: crypto.randomUUID(),
      report_type: analysisData.reportType,
      file_name: fileName,
      file_type: fileType,
      file_url: fileUrl,
      patient_name: analysisData.patientName,
      patient_age: analysisData.patientAge,
      analysis_data: analysisData,
      report_date: reportDate,
      lab_provider: analysisData.labProvider,
      referred_by_doctor: analysisData.referredByDoctor,
      ai_accuracy_percentage: analysisData.aiAccuracy,
      key_insights: analysisData.keyInsights,
      first_name: userData?.firstName,
      last_name: userData?.lastName,
      email: userData?.email,
      preferred_language: userData?.language || "English",
      password_hash: userData?.password ? await bcrypt.hash(userData.password, 10) : null,
      terms_accepted_at: new Date(),
    });

    if (analysisData.findings && analysisData.findings.length > 0) {
      await saveReportFindings(analysisData.findings, report.id);
    }

    res.json({ success: true, reportId: report.id });
  } catch (error) {
    console.error("Save report error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save report" });
  }
});

router.post("/auth/signin", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    const reports = await getHealthReportsByEmail(email.toLowerCase().trim());
    if (!reports || reports.length === 0) {
      return res.status(401).json({ error: "No account found with this email address." });
    }
    const latest = reports[0];
    if (!latest.password_hash) {
      return res.status(401).json({ error: "This account was created without a password. Please upload a new report to set one." });
    }
    const valid = await bcrypt.compare(password, latest.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "Incorrect password. Please try again." });
    }
    res.json(latest);
  } catch (error) {
    console.error("Sign-in error:", error);
    res.status(500).json({ error: "Sign in failed. Please try again." });
  }
});

router.get("/reports", async (req, res) => {
  try {
    const email = req.query.email as string | undefined;
    if (email) {
      const reports = await getHealthReportsByEmail(email);
      return res.json(reports);
    }
    const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
    const reports = await getHealthReports(limit);
    res.json(reports);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch reports" });
  }
});

router.get("/reports/:id", async (req, res) => {
  try {
    const report = await getHealthReportById(req.params.id);
    if (!report) return res.status(404).json({ error: "Report not found" });
    res.json(report);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch report" });
  }
});

router.delete("/reports/:id", async (req, res) => {
  try {
    await deleteHealthReport(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete report" });
  }
});

router.post("/appointments", async (req, res) => {
  try {
    const parsed = insertAppointmentSchema.safeParse({ ...req.body, id: crypto.randomUUID() });
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid appointment data", details: parsed.error.issues });
    }
    const appointment = await createAppointment(parsed.data);
    res.json(appointment);
  } catch (error) {
    console.error("Appointment error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to book appointment" });
  }
});

router.get("/appointments", async (req, res) => {
  try {
    const email = req.query.email as string | undefined;
    const appointments = await getAppointments(email);
    res.json(appointments);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch appointments" });
  }
});

router.post("/explain-condition", async (req, res) => {
  const { parameterName, value, explanation } = req.body;
  const apiKey = process.env.OPENAI_API_KEY_V1;
  if (!apiKey) return res.status(500).json({ error: "OpenAI API key not configured" });
  if (!parameterName) return res.status(400).json({ error: "parameterName is required" });

  try {
    const OpenAI = (await import("openai")).default;
    const openai = new OpenAI({ apiKey });

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: `You are a medical educator explaining conditions to patients in simple, friendly language.
Return ONLY valid JSON with this exact structure:
{
  "simpleExplanation": "2-3 sentences explaining what this condition/finding is in simple non-technical language a patient can understand",
  "whereInBody": "one sentence describing exactly where in the body this occurs (e.g. 'This happens at the junction of your stomach and the diaphragm, the dome-shaped muscle below your lungs')",
  "whatHappens": "one sentence describing the mechanism (e.g. 'A portion of the stomach pushes upward through the opening in the diaphragm')",
  "highlight": "ONE of these exact strings that best represents the affected organ/region: brain, heart, left_lung, right_lung, diaphragm, stomach, liver, gallbladder, pancreas, left_kidney, right_kidney, small_intestine, large_intestine, spine, blood, throat, uterus, prostate, general",
  "severity_note": "one short reassuring sentence about what this finding means for the patient"
}`
        },
        {
          role: "user",
          content: `Medical finding: "${parameterName}" — Value: "${value || 'abnormal'}"${explanation ? `\nContext: ${explanation}` : ''}\n\nExplain this to a patient.`
        }
      ],
      response_format: { type: "json_object" },
      max_tokens: 400,
    });

    const data = JSON.parse(completion.choices[0].message.content || "{}");
    res.json(data);
  } catch (err: any) {
    console.error("explain-condition error:", err);
    res.status(500).json({ error: "Failed to generate explanation" });
  }
});

router.patch("/appointments/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const appointment = await updateAppointmentStatus(req.params.id, status);
    if (!appointment) return res.status(404).json({ error: "Appointment not found" });
    res.json(appointment);
  } catch (error) {
    res.status(500).json({ error: "Failed to update appointment" });
  }
});

router.post("/auth/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email?.trim()) {
      return res.status(400).json({ error: "Email is required" });
    }
    const normalised = email.trim().toLowerCase();

    const exists = await emailExists(normalised);
    if (exists) {
      const tokenRow = await createPasswordResetToken(normalised);
      const appBaseUrl = process.env.APP_BASE_URL
        || (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : null)
        || "http://localhost:5000";
      const resetUrl = `${appBaseUrl}/reset-password?token=${tokenRow.token}`;
      await sendPasswordResetEmail(normalised, resetUrl);
    }

    res.json({ success: true });
  } catch (error) {
    console.error("forgot-password error:", error);
    res.json({ success: true });
  }
});

router.post("/auth/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ error: "Token and password are required" });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    const tokenRow = await getPasswordResetToken(token);
    if (!tokenRow) {
      return res.status(400).json({ error: "INVALID_TOKEN" });
    }
    if (tokenRow.used) {
      return res.status(400).json({ error: "TOKEN_USED" });
    }
    if (new Date() > new Date(tokenRow.expires_at)) {
      return res.status(400).json({ error: "TOKEN_EXPIRED" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await updatePasswordHashForEmail(tokenRow.email, passwordHash);
    await markTokenUsed(token);

    res.json({ success: true });
  } catch (error) {
    console.error("reset-password error:", error);
    res.status(500).json({ error: "Failed to reset password. Please try again." });
  }
});

router.post("/followup-reminder", async (req, res) => {
  try {
    const { email, patientName, followUpItems, doctorName, reportDate } = req.body;
    if (!email || !patientName || !Array.isArray(followUpItems) || followUpItems.length === 0) {
      return res.status(400).json({ error: "email, patientName and followUpItems are required" });
    }
    const result = await sendFollowUpReminderEmail(
      email,
      patientName,
      followUpItems,
      doctorName || "",
      reportDate || new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    );
    if (!result.success) {
      console.error("Follow-up reminder failed:", result.error);
    }
    res.json({ success: true });
  } catch (error) {
    console.error("followup-reminder error:", error);
    res.status(500).json({ error: "Failed to send reminder" });
  }
});

export default router;
