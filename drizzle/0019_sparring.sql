CREATE TABLE `sparring_positions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`fen` text NOT NULL,
	`side` text NOT NULL,
	`goal` text NOT NULL,
	`title` text NOT NULL,
	`saved` integer DEFAULT false NOT NULL,
	`plays` integer DEFAULT 0 NOT NULL,
	`successes` integer DEFAULT 0 NOT NULL,
	`last_result` text,
	`last_played_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sparring_source` ON `sparring_positions` (`source`);