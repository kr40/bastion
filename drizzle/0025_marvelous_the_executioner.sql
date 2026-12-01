CREATE INDEX `games_status_played` ON `games` (`analysis_status`,`played_at`);--> statement-breakpoint
CREATE INDEX `games_viewed_played` ON `games` (`viewed_at`,`played_at`);--> statement-breakpoint
CREATE INDEX `games_followup_done` ON `games` (`analysis_status`,`followed_up_at`,`analysed_at`);--> statement-breakpoint
CREATE INDEX `srs_cards_deck_due` ON `srs_cards` (`deck`,`suspended`,`due`);--> statement-breakpoint
CREATE INDEX `srs_cards_deck_source` ON `srs_cards` (`deck`,`source`);