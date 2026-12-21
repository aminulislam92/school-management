-- The product website on the main domain: per-student price, yearly free months, contact, and
-- the "free demo" requests (leads) the super admin follows up.
ALTER TABLE `PlatformSetting`
  ADD COLUMN `pricePerStudent` INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN `yearFreeMonths` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `salesPhone` VARCHAR(20) NULL DEFAULT '01740855599',
  ADD COLUMN `salesEmail` VARCHAR(120) NULL DEFAULT 'info@diverceit.net';

CREATE TABLE `DemoRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `school` VARCHAR(150) NOT NULL,
    `district` VARCHAR(60) NULL,
    `students` INTEGER NULL,
    `phone` VARCHAR(20) NOT NULL,
    `message` VARCHAR(500) NULL,
    `status` ENUM('NEW', 'CONTACTED', 'DEMO_DONE', 'WON', 'LOST') NOT NULL DEFAULT 'NEW',
    `note` VARCHAR(500) NULL,
    `ip` VARCHAR(45) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `DemoRequest_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `DemoRequest_ip_createdAt_idx`(`ip`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
