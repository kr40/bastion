CREATE TABLE `explorer_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `games` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`source_id` text,
	`white` text NOT NULL,
	`black` text NOT NULL,
	`white_rating` integer,
	`black_rating` integer,
	`result` text NOT NULL,
	`player_color` text,
	`time_control` text,
	`opening_name` text,
	`eco` text,
	`pgn` text NOT NULL,
	`played_at` integer,
	`imported_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `games_source_unique` ON `games` (`source`,`source_id`);--> statement-breakpoint
CREATE TABLE `position_evals` (
	`position_key` text PRIMARY KEY NOT NULL,
	`depth` integer NOT NULL,
	`multi_pv` integer NOT NULL,
	`lines` text NOT NULL,
	`engine` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
