-- The website's result search (/results): the school's switches, and each result's own.
ALTER TABLE `SchoolWebsite` ADD COLUMN `showResults` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `resultsNeedDob` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `resultsShowMarks` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `ResultBatch` ADD COLUMN `onWebsite` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `webLookups` INTEGER NOT NULL DEFAULT 0;
