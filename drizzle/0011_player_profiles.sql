CREATE TABLE `player_aliases` (
	`alias_key` text PRIMARY KEY NOT NULL,
	`alias` text NOT NULL,
	`player_key` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `player_profiles` (
	`key` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`fide_id` integer,
	`fide_match` text,
	`federation` text,
	`birth_year` integer,
	`title` text,
	`rating_standard` integer,
	`rating_rapid` integer,
	`rating_blitz` integer,
	`wikidata` text,
	`photo` text,
	`photo_credit` text,
	`photo_license` text,
	`photo_source` text,
	`bio` text,
	`bio_source` text,
	`looked_up_at` integer,
	`updated_at` integer NOT NULL
);
