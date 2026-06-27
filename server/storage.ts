import { db } from "./db.js";
import { healthReports, reportFindings, appointments, passwordResetTokens } from "../shared/schema.js";
import { eq, desc } from "drizzle-orm";
import type { HealthReport, InsertHealthReport, Appointment, InsertAppointment, PasswordResetToken } from "../shared/schema.js";

export async function saveHealthReport(data: InsertHealthReport): Promise<HealthReport> {
  const id = crypto.randomUUID();
  const [report] = await db.insert(healthReports).values({ ...data, id }).returning();
  return report;
}

export async function saveReportFindings(findings: any[], reportId: string): Promise<void> {
  if (findings.length === 0) return;
  const rows = findings.map((f) => ({
    id: crypto.randomUUID(),
    report_id: reportId,
    parameter: f.parameter,
    value: f.value,
    normal_range: f.normalRange || f.normal_range,
    status: f.status,
    explanation: f.explanation,
    precautions: f.precautions || [],
    diet_recommendations: f.diet || f.diet_recommendations || [],
    risks: f.risks || [],
    future_analysis: f.futureAnalysis || f.future_analysis || "",
    severity_tag: f.severityTag || f.severity_tag || null,
  }));
  await db.insert(reportFindings).values(rows);
}

export async function getHealthReports(limit?: number): Promise<HealthReport[]> {
  const query = db.select().from(healthReports).orderBy(desc(healthReports.created_at));
  if (limit) {
    return query.limit(limit);
  }
  return query;
}

export async function getHealthReportsByEmail(email: string): Promise<HealthReport[]> {
  return db.select().from(healthReports).where(eq(healthReports.email, email)).orderBy(desc(healthReports.created_at));
}

export async function emailExists(email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: healthReports.id })
    .from(healthReports)
    .where(eq(healthReports.email, email.toLowerCase().trim()))
    .limit(1);
  return !!row;
}

export async function getHealthReportById(id: string): Promise<HealthReport | null> {
  const [report] = await db.select().from(healthReports).where(eq(healthReports.id, id));
  return report || null;
}

export async function deleteHealthReport(id: string): Promise<boolean> {
  await db.delete(healthReports).where(eq(healthReports.id, id));
  return true;
}

export async function createAppointment(data: InsertAppointment): Promise<Appointment> {
  const id = crypto.randomUUID();
  const [appointment] = await db.insert(appointments).values({ ...data, id }).returning();
  return appointment;
}

export async function getAppointments(email?: string): Promise<Appointment[]> {
  if (email) {
    return db.select().from(appointments).where(eq(appointments.patient_email, email)).orderBy(desc(appointments.created_at));
  }
  return db.select().from(appointments).orderBy(desc(appointments.created_at));
}

export async function updateAppointmentStatus(id: string, status: string): Promise<Appointment | null> {
  const [appointment] = await db.update(appointments).set({ status, updated_at: new Date() }).where(eq(appointments.id, id)).returning();
  return appointment || null;
}

export async function createPasswordResetToken(email: string): Promise<PasswordResetToken> {
  const id = crypto.randomUUID();
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const [row] = await db
    .insert(passwordResetTokens)
    .values({ id, email: email.toLowerCase().trim(), token, expires_at: expiresAt, used: false })
    .returning();
  return row;
}

export async function getPasswordResetToken(token: string): Promise<PasswordResetToken | null> {
  const [row] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.token, token)).limit(1);
  return row || null;
}

export async function markTokenUsed(token: string): Promise<void> {
  await db.update(passwordResetTokens).set({ used: true }).where(eq(passwordResetTokens.token, token));
}

export async function updatePasswordHashForEmail(email: string, passwordHash: string): Promise<void> {
  await db.update(healthReports).set({ password_hash: passwordHash }).where(eq(healthReports.email, email.toLowerCase().trim()));
}
