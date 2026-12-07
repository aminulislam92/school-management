-- T18.1: the register of every stored file (written by the storage on each put / delete)
CREATE TABLE `StoredFile` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `key` VARCHAR(200) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `bytes` INTEGER NOT NULL,
    `contentType` VARCHAR(60) NOT NULL,
    `uploadedById` INTEGER NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StoredFile_key_key`(`key`),
    INDEX `StoredFile_schoolId_kind_idx`(`schoolId`, `kind`),
    INDEX `StoredFile_schoolId_createdAt_idx`(`schoolId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
