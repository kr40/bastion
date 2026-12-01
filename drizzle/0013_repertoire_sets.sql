DROP INDEX `repertoire_position`;--> statement-breakpoint
ALTER TABLE `repertoire` ADD `set` text DEFAULT 'main' NOT NULL;--> statement-breakpoint
ALTER TABLE `repertoire` ADD `note` text;--> statement-breakpoint
CREATE UNIQUE INDEX `repertoire_set_position` ON `repertoire` (`side`,`set`,`position_key`);