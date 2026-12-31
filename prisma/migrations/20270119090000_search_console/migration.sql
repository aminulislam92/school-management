-- Google Search Console (T19.4–T19.8)
ALTER TABLE `PlatformSetting`
    ADD COLUMN `googleSaEmail` VARCHAR(255) NULL,
    ADD COLUMN `googleSaKeyEnc` TEXT NULL,
    ADD COLUMN `googleProperty` VARCHAR(255) NULL,
    ADD COLUMN `googleTestedAt` DATETIME(3) NULL,
    ADD COLUMN `googleTestOk` BOOLEAN NULL,
    ADD COLUMN `googleTestError` VARCHAR(40) NULL;

ALTER TABLE `SchoolWebsite`
    ADD COLUMN `googleVerification` VARCHAR(100) NULL,
    ADD COLUMN `indexNowKey` VARCHAR(64) NULL;

CREATE TABLE `SearchConsoleStatus` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `property` VARCHAR(255) NULL,
    `sitemapUrl` VARCHAR(500) NULL,
    `submittedAt` DATETIME(3) NULL,
    `lastDownloadedAt` DATETIME(3) NULL,
    `sitemapErrors` INTEGER NULL,
    `sitemapWarnings` INTEGER NULL,
    `pending` BOOLEAN NULL,
    `homeVerdict` VARCHAR(20) NULL,
    `homeCoverage` VARCHAR(160) NULL,
    `homeLastCrawl` DATETIME(3) NULL,
    `checkedAt` DATETIME(3) NULL,
    `lastError` VARCHAR(40) NULL,
    `lastErrorAt` DATETIME(3) NULL,
    `schoolAskedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SearchConsoleStatus_schoolId_key`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SearchConsoleStatus` ADD CONSTRAINT `SearchConsoleStatus_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
