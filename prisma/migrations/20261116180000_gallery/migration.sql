-- The school website's photo gallery (whole photo + thumbnail, optional album) and video gallery (YouTube).
CREATE TABLE `GalleryPhoto` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `imageUrl` VARCHAR(191) NOT NULL,
    `thumbUrl` VARCHAR(191) NOT NULL,
    `caption` VARCHAR(150) NULL,
    `album` VARCHAR(80) NULL,
    `takenOn` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `GalleryPhoto_schoolId_takenOn_idx`(`schoolId`, `takenOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `GalleryVideo` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `youtubeId` VARCHAR(20) NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `takenOn` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `GalleryVideo_schoolId_takenOn_idx`(`schoolId`, `takenOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `GalleryPhoto` ADD CONSTRAINT `GalleryPhoto_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `GalleryVideo` ADD CONSTRAINT `GalleryVideo_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
