-- AlterTable
ALTER TABLE `PlatformSetting` ADD COLUMN `alertPhone` VARCHAR(20) NULL;

-- AlterTable
ALTER TABLE `SmsGatewayDevice` ADD COLUMN `alertedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `SmsGatewaySim` ADD COLUMN `alertedAt` DATETIME(3) NULL;

