-- T16.8: when a copy's label was printed (null: still to print)
ALTER TABLE `BookCopy` ADD COLUMN `labelledAt` DATETIME(3) NULL;
