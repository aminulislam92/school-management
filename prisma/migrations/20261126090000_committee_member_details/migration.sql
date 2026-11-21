-- AlterTable
ALTER TABLE `CommitteeMember` ADD COLUMN `qualification` VARCHAR(120) NULL,
    ADD COLUMN `occupation` VARCHAR(80) NULL,
    ADD COLUMN `presentAddress` VARCHAR(300) NULL,
    ADD COLUMN `permanentAddress` VARCHAR(300) NULL,
    ADD COLUMN `showAddress` BOOLEAN NOT NULL DEFAULT false;
