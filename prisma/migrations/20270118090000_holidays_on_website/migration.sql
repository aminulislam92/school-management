-- T27.1: a part-day holiday's closing time, and whether a holiday shows on the school's website
-- (the holidays already there do).
ALTER TABLE `Holiday`
    ADD COLUMN `closesAt` VARCHAR(5) NULL,
    ADD COLUMN `onWebsite` BOOLEAN NOT NULL DEFAULT true;
