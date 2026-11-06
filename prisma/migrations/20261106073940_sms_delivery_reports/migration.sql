-- AlterTable
ALTER TABLE `SmsProviderConfig` ADD COLUMN `dlrToken` VARCHAR(64) NULL;

-- CreateIndex
CREATE INDEX `SmsMessage_providerConfigId_externalId_idx` ON `SmsMessage`(`providerConfigId`, `externalId`);

-- CreateIndex
CREATE UNIQUE INDEX `SmsProviderConfig_dlrToken_key` ON `SmsProviderConfig`(`dlrToken`);

