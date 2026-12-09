-- CreateTable
CREATE TABLE `FinanceBudget` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `fiscalYear` INTEGER NOT NULL,
    `headId` INTEGER NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `FinanceBudget_headId_idx`(`headId`),
    UNIQUE INDEX `FinanceBudget_schoolId_fiscalYear_headId_key`(`schoolId`, `fiscalYear`, `headId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `FinanceBudget` ADD CONSTRAINT `FinanceBudget_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FinanceBudget` ADD CONSTRAINT `FinanceBudget_headId_fkey` FOREIGN KEY (`headId`) REFERENCES `FinanceHead`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
