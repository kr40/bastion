CREATE TABLE `ref_databases` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`path` text NOT NULL,
	`status` text NOT NULL,
	`games` integer DEFAULT 0 NOT NULL,
	`bytes_done` integer DEFAULT 0 NOT NULL,
	`bytes_total` integer DEFAULT 0 NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE TABLE `ref_games` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`db_id` integer NOT NULL,
	`white` text NOT NULL,
	`black` text NOT NULL,
	`white_elo` integer,
	`black_elo` integer,
	`result` text NOT NULL,
	`date` text,
	`year` integer,
	`event` text,
	`site` text,
	`eco` text,
	`plies` integer NOT NULL,
	`moves` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ref_games_white` ON `ref_games` (`db_id`,`white`);--> statement-breakpoint
CREATE INDEX `ref_games_black` ON `ref_games` (`db_id`,`black`);--> statement-breakpoint
CREATE INDEX `ref_games_eco` ON `ref_games` (`db_id`,`eco`);--> statement-breakpoint
CREATE INDEX `ref_games_year` ON `ref_games` (`db_id`,`year`);--> statement-breakpoint
CREATE TABLE `ref_tree` (
	`db_id` integer NOT NULL,
	`pos` text NOT NULL,
	`uci` text NOT NULL,
	`san` text NOT NULL,
	`white` integer DEFAULT 0 NOT NULL,
	`draws` integer DEFAULT 0 NOT NULL,
	`black` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ref_tree_move` ON `ref_tree` (`db_id`,`pos`,`uci`);