-- AlterTable
ALTER TABLE `AdmissionApplication` ADD COLUMN `examRoll` INTEGER NULL;

-- AlterTable
ALTER TABLE `AdmissionSeat` ADD COLUMN `examAt` DATETIME(3) NULL,
    ADD COLUMN `examNote` TEXT NULL,
    ADD COLUMN `examPlace` VARCHAR(200) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `AdmissionApplication_seatId_examRoll_key` ON `AdmissionApplication`(`seatId`, `examRoll`);

