-- AlterTable
ALTER TABLE `SmsMessage` ADD COLUMN `refKey` VARCHAR(100) NULL,
    MODIFY `status` ENUM('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'QUEUED';

-- CreateIndex
CREATE INDEX `SmsMessage_schoolId_refKey_idx` ON `SmsMessage`(`schoolId`, `refKey`);

