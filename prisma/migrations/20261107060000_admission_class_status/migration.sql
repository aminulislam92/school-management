-- AlterTable
ALTER TABLE `AdmissionSeat` ADD COLUMN `applyFrom` DATETIME(3) NULL,
    ADD COLUMN `applyTo` DATETIME(3) NULL,
    ADD COLUMN `isOpen` BOOLEAN NOT NULL DEFAULT true;

