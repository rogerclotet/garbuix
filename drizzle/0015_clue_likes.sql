CREATE TABLE "clue_likes" (
	"delivery_id" text PRIMARY KEY NOT NULL,
	"responder_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clue_likes" ADD CONSTRAINT "clue_likes_responder_id_user_id_fk" FOREIGN KEY ("responder_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clue_likes_responder_idx" ON "clue_likes" USING btree ("responder_id");