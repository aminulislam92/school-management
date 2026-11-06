-- AlterTable
ALTER TABLE `SchoolSetting` ADD COLUMN `absentStreakDays` INTEGER NOT NULL DEFAULT 7;

-- AlterTable
ALTER TABLE `Student` ADD COLUMN `leftKind` ENUM('TC', 'DROPOUT', 'OTHER') NULL;


-- Students who left before T5.8a all left with a TC
UPDATE `Student` SET `leftKind` = 'TC' WHERE `status` = 'LEFT' AND `leftKind` IS NULL;
