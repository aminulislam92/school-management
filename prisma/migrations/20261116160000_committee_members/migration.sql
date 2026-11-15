-- The managing committee / governing body on the school's website, and its heading.
ALTER TABLE `SchoolWebsite` ADD COLUMN `committeeTitle` VARCHAR(60) NULL;

CREATE TABLE `CommitteeMember` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `post` VARCHAR(80) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `showPhone` BOOLEAN NOT NULL DEFAULT false,
    `photoUrl` VARCHAR(191) NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommitteeMember_schoolId_sortOrder_idx`(`schoolId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `CommitteeMember` ADD CONSTRAINT `CommitteeMember_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
