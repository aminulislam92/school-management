-- T16.6: may a book still out stop a student's TC (default: only a warning)
ALTER TABLE `LibrarySetting` ADD COLUMN `tcBlocks` BOOLEAN NOT NULL DEFAULT false;
