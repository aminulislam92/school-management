-- AlterTable
ALTER TABLE `AdmissionPaySetting` ADD COLUMN `feeBkashEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `feeCashEnabled` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `feeInstructions` TEXT NULL,
    ADD COLUMN `feeSslEnabled` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Expense` MODIFY `method` ENUM('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'SSLCOMMERZ', 'BKASH_PGW') NOT NULL DEFAULT 'CASH';

-- AlterTable
ALTER TABLE `Payment` MODIFY `method` ENUM('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'SSLCOMMERZ', 'BKASH_PGW') NOT NULL;

-- AlterTable
ALTER TABLE `SubscriptionPayment` MODIFY `method` ENUM('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'SSLCOMMERZ', 'BKASH_PGW') NOT NULL;

-- CreateTable
CREATE TABLE `FeeOnlinePayment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `enrollmentId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `method` ENUM('BKASH', 'NAGAD', 'ROCKET', 'SSLCOMMERZ', 'BKASH_PGW', 'CASH') NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `tranId` VARCHAR(40) NOT NULL,
    `gatewayRef` VARCHAR(80) NULL,
    `trxId` VARCHAR(100) NULL,
    `status` ENUM('PENDING', 'VERIFIED', 'REJECTED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `note` VARCHAR(200) NULL,
    `paymentId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `verifiedAt` DATETIME(3) NULL,

    UNIQUE INDEX `FeeOnlinePayment_tranId_key`(`tranId`),
    UNIQUE INDEX `FeeOnlinePayment_paymentId_key`(`paymentId`),
    INDEX `FeeOnlinePayment_schoolId_createdAt_idx`(`schoolId`, `createdAt`),
    INDEX `FeeOnlinePayment_gatewayRef_idx`(`gatewayRef`),
    INDEX `FeeOnlinePayment_enrollmentId_idx`(`enrollmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `FeeOnlinePayment` ADD CONSTRAINT `FeeOnlinePayment_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `Payment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

