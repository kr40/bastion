CREATE TABLE `puzzle_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`puzzle_id` text NOT NULL,
	`solved` integer NOT NULL,
	`used_hint` integer DEFAULT false NOT NULL,
	`rating_before` integer NOT NULL,
	`rating_after` integer NOT NULL,
	`took_ms` integer,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `puzzle_attempts_puzzle` ON `puzzle_attempts` (`puzzle_id`);--> statement-breakpoint
CREATE INDEX `puzzle_attempts_at` ON `puzzle_attempts` (`at`);--> statement-breakpoint
CREATE TABLE `puzzles` (
	`id` text PRIMARY KEY NOT NULL,
	`fen` text NOT NULL,
	`moves` text NOT NULL,
	`rating` integer NOT NULL,
	`popularity` integer NOT NULL,
	`plays` integer NOT NULL,
	`themes` text NOT NULL,
	`opening_tags` text
);
--> statement-breakpoint
CREATE INDEX `puzzles_rating` ON `puzzles` (`rating`);--> statement-breakpoint
CREATE TABLE `review_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`card_id` text NOT NULL,
	`rating` integer NOT NULL,
	`reviewed_at` integer NOT NULL,
	`took_ms` integer,
	`log` text
);
--> statement-breakpoint
CREATE INDEX `review_log_card` ON `review_log` (`card_id`);--> statement-breakpoint
CREATE INDEX `review_log_at` ON `review_log` (`reviewed_at`);--> statement-breakpoint
CREATE TABLE `skill_ratings` (
	`key` text PRIMARY KEY NOT NULL,
	`rating` integer NOT NULL,
	`rd` integer NOT NULL,
	`volatility` text NOT NULL,
	`games` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `srs_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`deck` text NOT NULL,
	`side` text NOT NULL,
	`position_key` text NOT NULL,
	`fen` text NOT NULL,
	`uci` text NOT NULL,
	`san` text NOT NULL,
	`path` text,
	`source` text NOT NULL,
	`note` text,
	`state` text NOT NULL,
	`due` integer NOT NULL,
	`introduced_at` integer,
	`suspended` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `srs_cards_position` ON `srs_cards` (`deck`,`side`,`position_key`);--> statement-breakpoint
CREATE INDEX `srs_cards_due` ON `srs_cards` (`due`);