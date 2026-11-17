-- A compulsory subject the school doesn't count in results yet (e.g. Physical Education): taught
-- and marked, outside GPA, pass/fail, total and merit. Every subject counts by default.
ALTER TABLE `ClassSubject` ADD COLUMN `countsInResult` BOOLEAN NOT NULL DEFAULT true;
