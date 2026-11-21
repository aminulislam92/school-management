-- Sonali Payment Gateway (SPG): the school's settings, and SPG as a way of paying

-- AlterTable
ALTER TABLE `AdmissionPaySetting` ADD COLUMN `spgEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `feeSpgEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `spgUsername` VARCHAR(191) NULL,
    ADD COLUMN `spgPassword` VARCHAR(191) NULL,
    ADD COLUMN `spgAccountNo` VARCHAR(191) NULL,
    ADD COLUMN `spgSandbox` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `AdmissionPayment` MODIFY `method` ENUM('BKASH', 'NAGAD', 'ROCKET', 'SSLCOMMERZ', 'BKASH_PGW', 'SPG', 'CASH') NOT NULL;

-- AlterTable
ALTER TABLE `FeeOnlinePayment` MODIFY `method` ENUM('BKASH', 'NAGAD', 'ROCKET', 'SSLCOMMERZ', 'BKASH_PGW', 'SPG', 'CASH') NOT NULL;

-- AlterTable
ALTER TABLE `Payment` MODIFY `method` ENUM('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'SSLCOMMERZ', 'BKASH_PGW', 'SPG') NOT NULL;

-- AlterTable
ALTER TABLE `SubscriptionPayment` MODIFY `method` ENUM('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'SSLCOMMERZ', 'BKASH_PGW', 'SPG') NOT NULL;

-- AlterTable
ALTER TABLE `Expense` MODIFY `method` ENUM('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'SSLCOMMERZ', 'BKASH_PGW', 'SPG') NOT NULL DEFAULT 'CASH';
