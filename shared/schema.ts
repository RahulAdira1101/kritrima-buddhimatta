import { pgTable, text, jsonb, integer, timestamp, date, decimal, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const healthReports = pgTable("health_reports", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  report_type: text("report_type").notNull(),
  file_name: text("file_name").notNull(),
  file_type: text("file_type").notNull(),
  file_url: text("file_url"),
  patient_name: text("patient_name"),
  patient_age: text("patient_age"),
  analysis_data: jsonb("analysis_data"),
  report_date: date("report_date"),
  analysis_date: timestamp("analysis_date", { withTimezone: true }).defaultNow(),
  lab_provider: text("lab_provider"),
  referred_by_doctor: text("referred_by_doctor"),
  ai_accuracy_percentage: integer("ai_accuracy_percentage"),
  key_insights: jsonb("key_insights"),
  first_name: text("first_name"),
  last_name: text("last_name"),
  email: text("email"),
  preferred_language: text("preferred_language").default("English"),
  password_hash: text("password_hash"),
  terms_accepted_at: timestamp("terms_accepted_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const reportFindings = pgTable("report_findings", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  report_id: text("report_id").references(() => healthReports.id, { onDelete: "cascade" }),
  parameter: text("parameter").notNull(),
  value: text("value").notNull(),
  normal_range: text("normal_range").notNull(),
  status: text("status").notNull(),
  explanation: text("explanation").notNull(),
  precautions: jsonb("precautions").default([]),
  diet_recommendations: jsonb("diet_recommendations").default([]),
  risks: jsonb("risks").default([]),
  future_analysis: text("future_analysis"),
  severity_tag: text("severity_tag"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const appointments = pgTable("appointments", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  patient_name: text("patient_name").notNull(),
  patient_email: text("patient_email").notNull(),
  patient_phone: text("patient_phone").notNull(),
  doctor_id: text("doctor_id").notNull(),
  doctor_name: text("doctor_name").notNull(),
  specialization: text("specialization").notNull(),
  hospital: text("hospital").notNull(),
  appointment_date: date("appointment_date").notNull(),
  appointment_time: text("appointment_time").notNull(),
  status: text("status").notNull().default("pending"),
  notes: text("notes"),
  report_id: text("report_id").references(() => healthReports.id, { onDelete: "set null" }),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  token: text("token").notNull().unique(),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
  used: boolean("used").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;

export const insertHealthReportSchema = createInsertSchema(healthReports).omit({
  created_at: true,
  updated_at: true,
  analysis_date: true,
});

export const insertAppointmentSchema = createInsertSchema(appointments).omit({
  created_at: true,
  updated_at: true,
});

export type HealthReport = typeof healthReports.$inferSelect;
export type InsertHealthReport = z.infer<typeof insertHealthReportSchema>;
export type Appointment = typeof appointments.$inferSelect;
export type InsertAppointment = z.infer<typeof insertAppointmentSchema>;
