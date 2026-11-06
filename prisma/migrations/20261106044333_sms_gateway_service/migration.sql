-- DropIndex
DROP INDEX `SmsGatewayDevice_tokenHash_key` ON `SmsGatewayDevice`;

-- AlterTable
ALTER TABLE `PlatformSetting` ADD COLUMN `gatewayPassEnc` TEXT NULL,
    ADD COLUMN `gatewayUrl` VARCHAR(191) NOT NULL DEFAULT 'https://api.sms-gate.app',
    ADD COLUMN `gatewayUser` VARCHAR(191) NULL,
    ADD COLUMN `webhookKeyEnc` TEXT NULL,
    ADD COLUMN `webhookToken` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `SmsGatewayDevice` DROP COLUMN `tokenHash`,
    ADD COLUMN `externalId` VARCHAR(191) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `PlatformSetting_webhookToken_key` ON `PlatformSetting`(`webhookToken`);

-- CreateIndex
CREATE UNIQUE INDEX `SmsGatewayDevice_externalId_key` ON `SmsGatewayDevice`(`externalId`);

