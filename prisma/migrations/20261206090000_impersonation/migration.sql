-- T6.17: the super admin entering a school as one of its admins (the platform's own log)
CREATE TABLE `Impersonation` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `superUserId` INTEGER NOT NULL,
    `schoolId` INTEGER NOT NULL,
    `asUserId` INTEGER NOT NULL,
    `tokenId` VARCHAR(64) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `until` DATETIME(3) NULL,
    `endedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Impersonation_tokenId_key`(`tokenId`),
    INDEX `Impersonation_schoolId_createdAt_idx`(`schoolId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Impersonation` ADD CONSTRAINT `Impersonation_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
