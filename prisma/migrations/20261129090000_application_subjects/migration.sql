-- AlterTable
ALTER TABLE `AdmissionApplication` ADD COLUMN `electiveSubjectIds` JSON NULL,
    ADD COLUMN `optionalSubjectId` INTEGER NULL;
