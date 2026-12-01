CREATE TABLE `common_mistakes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`side` text NOT NULL,
	`position_key` text NOT NULL,
	`fen` text NOT NULL,
	`path` text,
	`reply_uci` text NOT NULL,
	`reply_san` text NOT NULL,
	`share` real NOT NULL,
	`games` integer NOT NULL,
	`source` text NOT NULL,
	`loss` real NOT NULL,
	`refutation` text NOT NULL,
	`depth` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `common_mistakes_reply` ON `common_mistakes` (`side`,`position_key`,`reply_uci`);