-- AlterTable
ALTER TABLE `Expense` ADD COLUMN `approval` ENUM('APPROVED', 'PENDING', 'REJECTED') NOT NULL DEFAULT 'APPROVED',
    ADD COLUMN `approvedAt` DATETIME(3) NULL,
    ADD COLUMN `approvedById` INTEGER NULL,
    ADD COLUMN `rejectReason` VARCHAR(200) NULL,
    ADD COLUMN `resolutionNo` VARCHAR(60) NULL,
    ADD COLUMN `voucherKey` VARCHAR(200) NULL;

-- AlterTable
ALTER TABLE `SchoolSetting` ADD COLUMN `expenseApprovalOver` DECIMAL(12, 2) NULL DEFAULT 5000;

-- CreateIndex
CREATE INDEX `Expense_schoolId_approval_idx` ON `Expense`(`schoolId`, `approval`);
