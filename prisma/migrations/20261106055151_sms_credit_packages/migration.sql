-- AlterTable
ALTER TABLE `PlatformSetting` ADD COLUMN `creditPricePaisa` INTEGER NOT NULL DEFAULT 40;

-- CreateTable
CREATE TABLE `SmsCreditPackage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `credits` INTEGER NOT NULL,
    `pricePaisa` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

