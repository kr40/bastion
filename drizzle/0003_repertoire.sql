CREATE TABLE `repertoire` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`side` text NOT NULL,
	`position_key` text NOT NULL,
	`fen` text NOT NULL,
	`uci` text NOT NULL,
	`san` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `repertoire_position` ON `repertoire` (`side`,`position_key`);