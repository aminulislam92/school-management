-- AlterTable
ALTER TABLE `Expense` ADD COLUMN `headId` INTEGER NULL;

-- CreateTable
CREATE TABLE `FinanceHead` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `kind` ENUM('INCOME', 'EXPENSE') NOT NULL,
    `nameBn` VARCHAR(60) NOT NULL,
    `nameEn` VARCHAR(60) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `FinanceHead_schoolId_kind_sortOrder_idx`(`schoolId`, `kind`, `sortOrder`),
    UNIQUE INDEX `FinanceHead_schoolId_kind_nameBn_key`(`schoolId`, `kind`, `nameBn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Expense_headId_idx` ON `Expense`(`headId`);

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_headId_fkey` FOREIGN KEY (`headId`) REFERENCES `FinanceHead`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FinanceHead` ADD CONSTRAINT `FinanceHead_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
