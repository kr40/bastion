CREATE TABLE `puzzle_index` (
	`key` integer NOT NULL,
	`rating` integer NOT NULL,
	`puzzle_id` text NOT NULL,
	PRIMARY KEY(`key`, `rating`, `puzzle_id`)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `puzzle_keys` (
	`id` integer PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`puzzles` integer DEFAULT 0 NOT NULL,
	`lesson` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `puzzle_keys_key_unique` ON `puzzle_keys` (`key`);--> statement-breakpoint
DROP INDEX `puzzles_rating`;--> statement-breakpoint
ALTER TABLE `puzzles` ADD `rd` integer DEFAULT 75 NOT NULL;--> statement-breakpoint
CREATE INDEX `puzzles_rating_id` ON `puzzles` (`rating`,`id`);