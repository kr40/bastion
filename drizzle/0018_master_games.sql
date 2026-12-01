CREATE TABLE `guess_games` (
	`ref` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`side` text NOT NULL,
	`ply` integer NOT NULL,
	`points` real NOT NULL,
	`asked` integer NOT NULL,
	`log` text NOT NULL,
	`finished` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `study_games` (
	`db_id` integer NOT NULL,
	`game_id` integer NOT NULL,
	`title` text NOT NULL,
	`added_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `study_games_ref` ON `study_games` (`db_id`,`game_id`);