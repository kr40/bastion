CREATE TABLE `analyses` (
	`key` text PRIMARY KEY NOT NULL,
	`tree` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_databases` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_games` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`db_id` integer NOT NULL,
	`white` text NOT NULL,
	`black` text NOT NULL,
	`event` text,
	`date` text,
	`result` text NOT NULL,
	`white_elo` integer,
	`black_elo` integer,
	`eco` text,
	`plies` integer NOT NULL,
	`annotated` integer DEFAULT false NOT NULL,
	`tree` text NOT NULL,
	`source` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `user_games_db` ON `user_games` (`db_id`);