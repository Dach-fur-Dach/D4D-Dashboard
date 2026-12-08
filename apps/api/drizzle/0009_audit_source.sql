CREATE TYPE "public"."audit_source" AS ENUM('web', 'claude');--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "source" "audit_source" DEFAULT 'web' NOT NULL;