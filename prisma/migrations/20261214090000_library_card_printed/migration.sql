-- T16.4: when a library card was printed (null: given or renewed since, to print)
ALTER TABLE `LibraryCard` ADD COLUMN `printedAt` DATETIME(3) NULL;
