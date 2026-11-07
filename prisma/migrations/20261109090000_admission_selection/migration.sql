-- AlterTable
ALTER TABLE `AdmissionApplication` ADD COLUMN `examAbsent` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `examMarks` DECIMAL(6, 2) NULL,
    ADD COLUMN `meritPos` INTEGER NULL,
    ADD COLUMN `studentId` INTEGER NULL;

-- AlterTable
ALTER TABLE `AdmissionSeat` ADD COLUMN `lotterySeed` VARCHAR(191) NULL,
    ADD COLUMN `resultAt` DATETIME(3) NULL,
    ADD COLUMN `resultNote` TEXT NULL,
    ADD COLUMN `selectedAt` DATETIME(3) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `AdmissionApplication_studentId_key` ON `AdmissionApplication`(`studentId`);

-- AddForeignKey
ALTER TABLE `AdmissionApplication` ADD CONSTRAINT `AdmissionApplication_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `Student`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

