-- AlterTable
ALTER TABLE `Notice` ADD COLUMN `onWebsite` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `SchoolWebsite` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `theme` VARCHAR(191) NOT NULL DEFAULT 'green',
    `tagline` VARCHAR(191) NULL,
    `about` TEXT NULL,
    `foundedYear` INTEGER NULL,
    `bannerUrl` VARCHAR(191) NULL,
    `headName` VARCHAR(191) NULL,
    `headTitle` VARCHAR(191) NULL,
    `headMessage` TEXT NULL,
    `headPhotoUrl` VARCHAR(191) NULL,
    `showTeachers` BOOLEAN NOT NULL DEFAULT true,
    `showStats` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SchoolWebsite_schoolId_key`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SchoolWebsite` ADD CONSTRAINT `SchoolWebsite_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

