-- AlterTable
ALTER TABLE `AdmissionApplication` ADD COLUMN `fatherDead` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `fatherNameEn` VARCHAR(100) NULL,
    ADD COLUMN `fatherNid` VARCHAR(17) NULL,
    ADD COLUMN `fatherOccupation` VARCHAR(80) NULL,
    ADD COLUMN `fatherPhone` VARCHAR(11) NULL,
    ADD COLUMN `guardianLabel` VARCHAR(40) NULL,
    ADD COLUMN `guardianName` VARCHAR(100) NULL,
    ADD COLUMN `motherDead` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `motherNameEn` VARCHAR(100) NULL,
    ADD COLUMN `motherNid` VARCHAR(17) NULL,
    ADD COLUMN `motherOccupation` VARCHAR(80) NULL,
    ADD COLUMN `motherPhone` VARCHAR(11) NULL,
    ADD COLUMN `permanentAddress` TEXT NULL,
    ADD COLUMN `permanentPlace` JSON NULL,
    ADD COLUMN `photoKey` VARCHAR(191) NULL,
    ADD COLUMN `presentPlace` JSON NULL;

-- AlterTable
ALTER TABLE `Student` ADD COLUMN `fatherDead` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `fatherNameEn` VARCHAR(100) NULL,
    ADD COLUMN `fatherNid` VARCHAR(17) NULL,
    ADD COLUMN `fatherOccupation` VARCHAR(80) NULL,
    ADD COLUMN `motherDead` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `motherNameEn` VARCHAR(100) NULL,
    ADD COLUMN `motherNid` VARCHAR(17) NULL,
    ADD COLUMN `motherOccupation` VARCHAR(80) NULL;

