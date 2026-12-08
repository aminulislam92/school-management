-- CreateTable
CREATE TABLE `SitePopup` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `body` VARCHAR(400) NULL,
    `imageUrl` VARCHAR(200) NULL,
    `linkLabel` VARCHAR(40) NULL,
    `linkUrl` VARCHAR(300) NULL,
    `startsAt` DATETIME(3) NULL,
    `endsAt` DATETIME(3) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `autoCloseSec` INTEGER NOT NULL DEFAULT 8,
    `everyPage` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SitePopup_schoolId_sortOrder_idx`(`schoolId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SitePopup` ADD CONSTRAINT `SitePopup_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
