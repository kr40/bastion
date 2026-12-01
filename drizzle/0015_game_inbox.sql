ALTER TABLE `games` ADD `viewed_at` integer;--> statement-breakpoint
ALTER TABLE `games` ADD `followed_up_at` integer;--> statement-breakpoint
ALTER TABLE `games` ADD `follow_up` text;--> statement-breakpoint
-- Games already here count as seen and followed up, so the inbox and the opening checks start with the next games you play.
UPDATE `games` SET `viewed_at` = `imported_at`, `followed_up_at` = `imported_at`;
