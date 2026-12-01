ALTER TABLE `games` ADD `source_url` text;--> statement-breakpoint
ALTER TABLE `games` ADD `start_fen` text DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `moves` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `book_plies` integer;--> statement-breakpoint
ALTER TABLE `games` ADD `termination` text;--> statement-breakpoint
ALTER TABLE `games` ADD `analysis_status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `analysis_error` text;--> statement-breakpoint
ALTER TABLE `games` ADD `analysis` text;--> statement-breakpoint
ALTER TABLE `games` ADD `analysis_engine` text;--> statement-breakpoint
ALTER TABLE `games` ADD `analysed_at` integer;--> statement-breakpoint
CREATE INDEX `games_played_at` ON `games` (`played_at`);--> statement-breakpoint
CREATE INDEX `games_analysis_status` ON `games` (`analysis_status`);