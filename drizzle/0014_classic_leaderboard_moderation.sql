CREATE TABLE "leaderboard_marks" (
	"id" text PRIMARY KEY NOT NULL,
	"participant_id" text NOT NULL,
	"date_key" date NOT NULL,
	"name" text NOT NULL,
	"marked_by" text NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cleared_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "leaderboard_moderated_guests" (
	"guest_participant_id" text PRIMARY KEY NOT NULL,
	"user_participant_id" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "leaderboard_marks_active_date_idx" ON "leaderboard_marks" USING btree ("participant_id","date_key") WHERE "leaderboard_marks"."cleared_at" is null;