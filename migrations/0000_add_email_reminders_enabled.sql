CREATE TABLE "appointments" (
	"id" text PRIMARY KEY DEFAULT 'gen_random_uuid()' NOT NULL,
	"patient_name" text NOT NULL,
	"patient_email" text NOT NULL,
	"patient_phone" text NOT NULL,
	"doctor_id" text NOT NULL,
	"doctor_name" text NOT NULL,
	"specialization" text NOT NULL,
	"hospital" text NOT NULL,
	"appointment_date" date NOT NULL,
	"appointment_time" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"notes" text,
	"report_id" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "diet_charts" (
	"id" text PRIMARY KEY NOT NULL,
	"report_id" text,
	"patient_name" text,
	"patient_email" text,
	"chart_data" jsonb NOT NULL,
	"email_reminders_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "diet_progress" (
	"id" text PRIMARY KEY NOT NULL,
	"patient_email" text NOT NULL,
	"start_date" date NOT NULL,
	"milestones" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "diet_progress_patient_email_unique" UNIQUE("patient_email")
);
--> statement-breakpoint
CREATE TABLE "health_reports" (
	"id" text PRIMARY KEY DEFAULT 'gen_random_uuid()' NOT NULL,
	"report_type" text NOT NULL,
	"file_name" text NOT NULL,
	"file_type" text NOT NULL,
	"file_url" text,
	"patient_name" text,
	"patient_age" text,
	"analysis_data" jsonb,
	"report_date" date,
	"analysis_date" timestamp with time zone DEFAULT now(),
	"lab_provider" text,
	"referred_by_doctor" text,
	"ai_accuracy_percentage" integer,
	"key_insights" jsonb,
	"first_name" text,
	"last_name" text,
	"email" text,
	"preferred_language" text DEFAULT 'English',
	"password_hash" text,
	"terms_accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "password_reset_tokens_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "report_findings" (
	"id" text PRIMARY KEY DEFAULT 'gen_random_uuid()' NOT NULL,
	"report_id" text,
	"parameter" text NOT NULL,
	"value" text NOT NULL,
	"normal_range" text NOT NULL,
	"status" text NOT NULL,
	"explanation" text NOT NULL,
	"precautions" jsonb DEFAULT '[]'::jsonb,
	"diet_recommendations" jsonb DEFAULT '[]'::jsonb,
	"risks" jsonb DEFAULT '[]'::jsonb,
	"future_analysis" text,
	"severity_tag" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_report_id_health_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."health_reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diet_charts" ADD CONSTRAINT "diet_charts_report_id_health_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."health_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_findings" ADD CONSTRAINT "report_findings_report_id_health_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."health_reports"("id") ON DELETE cascade ON UPDATE no action;