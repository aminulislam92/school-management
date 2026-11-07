-- AlterTable
ALTER TABLE `AdmissionApplication` ADD COLUMN `decidedAt` DATETIME(3) NULL,
    ADD COLUMN `decidedById` INTEGER NULL,
    ADD COLUMN `decisionNote` TEXT NULL;

-- AlterTable
ALTER TABLE `SmsMessage` MODIFY `purpose` ENUM('OTP', 'ABSENT', 'RECEIPT', 'DUE_REMINDER', 'RESULT', 'NOTICE', 'BULK', 'SYSTEM', 'ADMISSION') NOT NULL;

-- CreateTable
CREATE TABLE `AdmissionPayment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `applicationId` INTEGER NOT NULL,
    `method` ENUM('BKASH', 'NAGAD', 'ROCKET', 'SSLCOMMERZ', 'CASH') NOT NULL,
    `status` ENUM('PENDING', 'VERIFIED', 'REJECTED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `amount` DECIMAL(10, 2) NOT NULL,
    `trxId` VARCHAR(191) NULL,
    `senderPhone` VARCHAR(191) NULL,
    `tranId` VARCHAR(191) NULL,
    `valId` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `verifiedById` INTEGER NULL,
    `verifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AdmissionPayment_tranId_key`(`tranId`),
    INDEX `AdmissionPayment_applicationId_idx`(`applicationId`),
    INDEX `AdmissionPayment_schoolId_status_idx`(`schoolId`, `status`),
    UNIQUE INDEX `AdmissionPayment_schoolId_method_trxId_key`(`schoolId`, `method`, `trxId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AdmissionPaySetting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `bkashNumber` VARCHAR(191) NULL,
    `bkashKind` VARCHAR(191) NULL,
    `nagadNumber` VARCHAR(191) NULL,
    `nagadKind` VARCHAR(191) NULL,
    `rocketNumber` VARCHAR(191) NULL,
    `rocketKind` VARCHAR(191) NULL,
    `instructions` TEXT NULL,
    `sslEnabled` BOOLEAN NOT NULL DEFAULT false,
    `sslStoreId` VARCHAR(191) NULL,
    `sslStorePass` VARCHAR(191) NULL,
    `sslSandbox` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AdmissionPaySetting_schoolId_key`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AdmissionApplication` ADD CONSTRAINT `AdmissionApplication_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionPayment` ADD CONSTRAINT `AdmissionPayment_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionPayment` ADD CONSTRAINT `AdmissionPayment_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `AdmissionApplication`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionPayment` ADD CONSTRAINT `AdmissionPayment_verifiedById_fkey` FOREIGN KEY (`verifiedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionPaySetting` ADD CONSTRAINT `AdmissionPaySetting_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

