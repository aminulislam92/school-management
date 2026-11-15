-- The home page's picture slider: up to 6 pictures in order. The single banner each school had
-- becomes its first picture (the same file), then the old column goes.
CREATE TABLE `SiteSlide` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `imageUrl` VARCHAR(191) NOT NULL,
    `caption` VARCHAR(120) NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SiteSlide_schoolId_sortOrder_idx`(`schoolId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SiteSlide` ADD CONSTRAINT `SiteSlide_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO `SiteSlide` (`schoolId`, `imageUrl`, `sortOrder`)
SELECT `schoolId`, `bannerUrl`, 0 FROM `SchoolWebsite` WHERE `bannerUrl` IS NOT NULL;

ALTER TABLE `SchoolWebsite` DROP COLUMN `bannerUrl`;
