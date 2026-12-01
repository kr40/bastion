CREATE TABLE `clipboard_games` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`db_id` integer NOT NULL,
	`game_id` integer NOT NULL,
	`added_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `clipboard_game` ON `clipboard_games` (`db_id`,`game_id`);--> statement-breakpoint
CREATE TABLE `saved_searches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`query` text NOT NULL,
	`created_at` integer NOT NULL
);
