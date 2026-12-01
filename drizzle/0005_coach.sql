CREATE TABLE `coach_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`thread_id` text NOT NULL,
	`role` text NOT NULL,
	`text` text NOT NULL,
	`extras` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coach_messages_thread` ON `coach_messages` (`thread_id`);--> statement-breakpoint
CREATE TABLE `coach_threads` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`history` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `explanations` (
	`key` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`model` text NOT NULL,
	`created_at` integer NOT NULL
);
