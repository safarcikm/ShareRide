CREATE TABLE "flyer_scans" (
	"number" integer NOT NULL,
	"day" date NOT NULL,
	"scans" integer NOT NULL,
	CONSTRAINT "flyer_scans_pkey" PRIMARY KEY("number","day"),
	CONSTRAINT "flyer_scans_number_check" CHECK ("flyer_scans"."number" between 1 and 9999),
	CONSTRAINT "flyer_scans_scans_check" CHECK ("flyer_scans"."scans" >= 1)
);
--> statement-breakpoint
CREATE TABLE "flyers" (
	"number" integer PRIMARY KEY NOT NULL,
	"place" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flyers_number_check" CHECK ("flyers"."number" between 1 and 9999),
	CONSTRAINT "flyers_place_check" CHECK (char_length("flyers"."place") between 1 and 80)
);
