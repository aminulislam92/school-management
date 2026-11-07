-- AlterTable
ALTER TABLE `AdmissionApplication` ADD COLUMN `groupId` INTEGER NULL,
    ADD COLUMN `sscBoard` VARCHAR(191) NULL,
    ADD COLUMN `sscGpa` DECIMAL(3, 2) NULL,
    ADD COLUMN `sscRegNo` VARCHAR(191) NULL,
    ADD COLUMN `sscRoll` VARCHAR(191) NULL,
    ADD COLUMN `sscYear` INTEGER NULL;

-- AlterTable
ALTER TABLE `AdmissionCircular` ADD COLUMN `ageOn` DATE NULL;

-- AlterTable
ALTER TABLE `AdmissionSeat` ADD COLUMN `maxAge` INTEGER NULL,
    ADD COLUMN `minAge` INTEGER NULL,
    MODIFY `selection` ENUM('LOTTERY', 'EXAM', 'MERIT') NOT NULL DEFAULT 'LOTTERY';

-- AddForeignKey
ALTER TABLE `AdmissionApplication` ADD CONSTRAINT `AdmissionApplication_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `Group`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

