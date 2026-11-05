-- DropForeignKey
ALTER TABLE `SmsGatewayDevice` DROP FOREIGN KEY `SmsGatewayDevice_schoolId_fkey`;

-- DropForeignKey
ALTER TABLE `SmsProviderConfig` DROP FOREIGN KEY `SmsProviderConfig_schoolId_fkey`;

-- DropIndex
DROP INDEX `SmsGatewayDevice_schoolId_idx` ON `SmsGatewayDevice`;

-- DropIndex
DROP INDEX `SmsProviderConfig_schoolId_isActive_idx` ON `SmsProviderConfig`;

-- AlterTable
ALTER TABLE `SchoolSetting` DROP COLUMN `otpSmsDriver`,
    DROP COLUMN `primarySmsDriver`,
    DROP COLUMN `smsFallbackEnabled`;

-- AlterTable
ALTER TABLE `SmsGatewayDevice` DROP COLUMN `ratePerMinute`,
    DROP COLUMN `schoolId`;

-- AlterTable
ALTER TABLE `SmsMessage` ADD COLUMN `costPaisa` INTEGER NULL,
    ADD COLUMN `sendAfter` DATETIME(3) NULL,
    ADD COLUMN `simId` INTEGER NULL;

-- AlterTable
ALTER TABLE `SmsProviderConfig` DROP COLUMN `schoolId`,
    ADD COLUMN `apiKeyLast4` VARCHAR(4) NULL,
    ADD COLUMN `costPaisa` INTEGER NOT NULL DEFAULT 25,
    ADD COLUMN `successText` VARCHAR(191) NULL,
    MODIFY `apiUrl` TEXT NULL;

-- CreateTable
CREATE TABLE `SmsGatewaySim` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `deviceId` INTEGER NOT NULL,
    `slot` INTEGER NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `operator` ENUM('GP', 'ROBI', 'BANGLALINK', 'TELETALK') NOT NULL,
    `dailyLimit` INTEGER NOT NULL DEFAULT 190,
    `perMinute` INTEGER NOT NULL DEFAULT 10,
    `costPaisa` INTEGER NOT NULL DEFAULT 10,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `failStreak` INTEGER NOT NULL DEFAULT 0,
    `pausedUntil` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SmsGatewaySim_deviceId_slot_key`(`deviceId`, `slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PlatformSetting` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `primarySmsDriver` ENUM('PROVIDER_API', 'MOBILE_GATEWAY') NOT NULL DEFAULT 'MOBILE_GATEWAY',
    `otpSmsDriver` ENUM('PROVIDER_API', 'MOBILE_GATEWAY') NOT NULL DEFAULT 'PROVIDER_API',
    `smsFallback` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `SmsMessage_simId_sentAt_idx` ON `SmsMessage`(`simId`, `sentAt`);

-- AddForeignKey
ALTER TABLE `SmsGatewaySim` ADD CONSTRAINT `SmsGatewaySim_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `SmsGatewayDevice`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SmsMessage` ADD CONSTRAINT `SmsMessage_simId_fkey` FOREIGN KEY (`simId`) REFERENCES `SmsGatewaySim`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

