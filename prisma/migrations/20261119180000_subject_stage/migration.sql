-- A subject's stage: its code is unique within the stage, as on the boards' own lists
-- (SSC 109 = Mathematics, HSC 109 = Economics). Every existing subject is for ALL classes.
ALTER TABLE `Subject` ADD COLUMN `stage` ENUM('ALL', 'PRE_PRIMARY', 'PRIMARY', 'SECONDARY', 'HIGHER_SECONDARY') NOT NULL DEFAULT 'ALL';

-- the new unique index first: the foreign key on schoolId needs an index that starts with it
CREATE UNIQUE INDEX `Subject_schoolId_stage_code_key` ON `Subject`(`schoolId`, `stage`, `code`);
DROP INDEX `Subject_schoolId_code_key` ON `Subject`;
