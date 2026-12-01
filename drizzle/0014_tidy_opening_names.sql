-- Chess.com opening names arrive as URL slugs, so apostrophes and hyphens were lost ("Kings Pawn Opening", "Caro Kann Defense").
-- Puts them back in games already imported; new imports are tidied by src/lib/games/opening-name.ts.
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Kings ', 'King''s ') WHERE `opening_name` LIKE '%Kings %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Queens ', 'Queen''s ') WHERE `opening_name` LIKE '%Queens %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Bishops ', 'Bishop''s ') WHERE `opening_name` LIKE '%Bishops %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Alekhines ', 'Alekhine''s ') WHERE `opening_name` LIKE '%Alekhines %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Petrovs ', 'Petrov''s ') WHERE `opening_name` LIKE '%Petrovs %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Birds ', 'Bird''s ') WHERE `opening_name` LIKE '%Birds %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Owens ', 'Owen''s ') WHERE `opening_name` LIKE '%Owens %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Anderssens ', 'Anderssen''s ') WHERE `opening_name` LIKE '%Anderssens %';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Caro Kann', 'Caro-Kann') WHERE `opening_name` LIKE '%Caro Kann%';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Nimzo Indian', 'Nimzo-Indian') WHERE `opening_name` LIKE '%Nimzo Indian%';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Bogo Indian', 'Bogo-Indian') WHERE `opening_name` LIKE '%Bogo Indian%';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Semi Slav', 'Semi-Slav') WHERE `opening_name` LIKE '%Semi Slav%';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Neo Grunfeld', 'Neo-Grünfeld') WHERE `opening_name` LIKE '%Neo Grunfeld%';--> statement-breakpoint
UPDATE `games` SET `opening_name` = replace(`opening_name`, 'Grunfeld', 'Grünfeld') WHERE `opening_name` LIKE '%Grunfeld%';
