CREATE TABLE `course_progress` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`course` text NOT NULL,
	`item` text NOT NULL,
	`solves` integer DEFAULT 0 NOT NULL,
	`first_mistakes` integer DEFAULT 0 NOT NULL,
	`shown` integer DEFAULT false NOT NULL,
	`last_mistakes` integer DEFAULT 0 NOT NULL,
	`first_at` integer NOT NULL,
	`last_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_progress_item` ON `course_progress` (`course`,`item`);