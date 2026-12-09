-- AlterTable
ALTER TABLE `Expense` ADD COLUMN `accountId` INTEGER NULL;

-- CreateTable
CREATE TABLE `FinanceAccount` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `kind` ENUM('CASH', 'BANK', 'MOBILE') NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `bankName` VARCHAR(80) NULL,
    `branch` VARCHAR(80) NULL,
    `accountNoSealed` TEXT NULL,
    `accountLast4` VARCHAR(4) NULL,
    `openingBalance` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `openingDate` DATE NOT NULL,
    `methods` JSON NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `FinanceAccount_schoolId_sortOrder_idx`(`schoolId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AccountTransfer` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `fromId` INTEGER NOT NULL,
    `toId` INTEGER NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `date` DATE NOT NULL,
    `note` VARCHAR(200) NULL,
    `status` ENUM('VALID', 'VOID') NOT NULL DEFAULT 'VALID',
    `voidReason` VARCHAR(200) NULL,
    `voidedById` INTEGER NULL,
    `voidedAt` DATETIME(3) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AccountTransfer_schoolId_date_idx`(`schoolId`, `date`),
    INDEX `AccountTransfer_fromId_idx`(`fromId`),
    INDEX `AccountTransfer_toId_idx`(`toId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Expense_accountId_idx` ON `Expense`(`accountId`);

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `FinanceAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FinanceAccount` ADD CONSTRAINT `FinanceAccount_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AccountTransfer` ADD CONSTRAINT `AccountTransfer_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AccountTransfer` ADD CONSTRAINT `AccountTransfer_fromId_fkey` FOREIGN KEY (`fromId`) REFERENCES `FinanceAccount`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AccountTransfer` ADD CONSTRAINT `AccountTransfer_toId_fkey` FOREIGN KEY (`toId`) REFERENCES `FinanceAccount`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
