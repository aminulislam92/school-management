-- AlterTable
ALTER TABLE `Expense` ADD COLUMN `grantId` INTEGER NULL;

-- CreateTable
CREATE TABLE `FinanceGrant` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `giver` VARCHAR(120) NULL,
    `purpose` VARCHAR(300) NULL,
    `isClosed` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `FinanceGrant_schoolId_idx`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OtherIncome` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `receiptNo` VARCHAR(20) NOT NULL,
    `headId` INTEGER NOT NULL,
    `accountId` INTEGER NULL,
    `grantId` INTEGER NULL,
    `date` DATE NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `method` ENUM('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'SSLCOMMERZ', 'BKASH_PGW', 'SPG') NOT NULL DEFAULT 'CASH',
    `fromName` VARCHAR(120) NOT NULL,
    `fromPhone` VARCHAR(20) NULL,
    `fromAddress` VARCHAR(200) NULL,
    `note` VARCHAR(300) NULL,
    `status` ENUM('VALID', 'VOID') NOT NULL DEFAULT 'VALID',
    `voidReason` VARCHAR(200) NULL,
    `voidedById` INTEGER NULL,
    `voidedAt` DATETIME(3) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `OtherIncome_schoolId_date_idx`(`schoolId`, `date`),
    INDEX `OtherIncome_headId_idx`(`headId`),
    INDEX `OtherIncome_accountId_idx`(`accountId`),
    INDEX `OtherIncome_grantId_idx`(`grantId`),
    UNIQUE INDEX `OtherIncome_schoolId_receiptNo_key`(`schoolId`, `receiptNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Expense_grantId_idx` ON `Expense`(`grantId`);

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_grantId_fkey` FOREIGN KEY (`grantId`) REFERENCES `FinanceGrant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FinanceGrant` ADD CONSTRAINT `FinanceGrant_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OtherIncome` ADD CONSTRAINT `OtherIncome_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OtherIncome` ADD CONSTRAINT `OtherIncome_headId_fkey` FOREIGN KEY (`headId`) REFERENCES `FinanceHead`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OtherIncome` ADD CONSTRAINT `OtherIncome_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `FinanceAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OtherIncome` ADD CONSTRAINT `OtherIncome_grantId_fkey` FOREIGN KEY (`grantId`) REFERENCES `FinanceGrant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
