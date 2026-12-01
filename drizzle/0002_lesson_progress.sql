CREATE TABLE `lesson_progress` (
	`slug` text NOT NULL,
	`chapter` text NOT NULL,
	`mistakes` integer DEFAULT 0 NOT NULL,
	`completed_at` integer NOT NULL,
	`times_completed` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lesson_progress_unique` ON `lesson_progress` (`slug`,`chapter`);