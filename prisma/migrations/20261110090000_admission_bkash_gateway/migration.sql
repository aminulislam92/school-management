-- AlterTable
ALTER TABLE `AdmissionPaySetting` DROP COLUMN `bkashKind`,
    DROP COLUMN `bkashNumber`,
    DROP COLUMN `nagadKind`,
    DROP COLUMN `nagadNumber`,
    DROP COLUMN `rocketKind`,
    DROP COLUMN `rocketNumber`,
    ADD COLUMN `bkashAppKey` VARCHAR(191) NULL,
    ADD COLUMN `bkashAppSecret` VARCHAR(191) NULL,
    ADD COLUMN `bkashEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `bkashPassword` VARCHAR(191) NULL,
    ADD COLUMN `bkashSandbox` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `bkashUsername` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `AdmissionPayment` MODIFY `method` ENUM('BKASH', 'NAGAD', 'ROCKET', 'SSLCOMMERZ', 'BKASH_PGW', 'CASH') NOT NULL;

-- CreateIndex
CREATE INDEX `AdmissionPayment_valId_idx` ON `AdmissionPayment`(`valId`);

