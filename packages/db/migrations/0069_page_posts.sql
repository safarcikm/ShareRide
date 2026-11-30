CREATE TABLE "page_posting_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"stopped_token_fingerprint" text,
	"stopped_at" timestamp with time zone,
	"last_posted_facebook_at" timestamp with time zone,
	"last_posted_instagram_at" timestamp with time zone,
	"last_problem" text,
	"last_problem_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_posting_state_one_row_check" CHECK ("page_posting_state"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "page_posts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"trip_id" uuid,
	"network" text NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"meta_id" text,
	"meta_link" text,
	"posted_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_try_at" timestamp with time zone,
	"failing_since" timestamp with time zone,
	"last_error" text,
	"words_hash" text,
	"handed_over_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_posts_network_check" CHECK ("page_posts"."network" in ('facebook', 'instagram')),
	CONSTRAINT "page_posts_status_check" CHECK ("page_posts"."status" in ('due', 'posted', 'removed', 'cancelled', 'skipped', 'given_up')),
	CONSTRAINT "page_posts_attempts_check" CHECK ("page_posts"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "page_post_id" uuid;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "post_on_pages" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "pages_taken_off_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "page_posts" ADD CONSTRAINT "page_posts_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "page_posts_trip_network_unique" ON "page_posts" USING btree ("trip_id","network");--> statement-breakpoint
CREATE INDEX "page_posts_waiting_index" ON "page_posts" USING btree ("status","next_try_at");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_page_post_id_page_posts_id_fk" FOREIGN KEY ("page_post_id") REFERENCES "public"."page_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_page_post_index" ON "notifications" USING btree ("page_post_id");--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_post_on_pages_check" CHECK ("trips"."post_on_pages" <@ array['facebook', 'instagram']::text[]);