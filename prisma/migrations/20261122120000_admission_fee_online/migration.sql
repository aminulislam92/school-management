-- T10.3: the admission fee online
ALTER TABLE `AdmissionSeat` ADD COLUMN `admitFeeOnline` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdmissionApplication` ADD COLUMN `confirmedAt` DATETIME(3) NULL;
ALTER TABLE `AdmissionPayment`
  ADD COLUMN `purpose` ENUM('APPLICATION', 'ADMISSION') NOT NULL DEFAULT 'APPLICATION',
  ADD COLUMN `lines` JSON NULL,
  ADD COLUMN `receiptId` INTEGER NULL;
CREATE UNIQUE INDEX `AdmissionPayment_receiptId_key` ON `AdmissionPayment`(`receiptId`);
ALTER TABLE `AdmissionPayment` ADD CONSTRAINT `AdmissionPayment_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `Payment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
