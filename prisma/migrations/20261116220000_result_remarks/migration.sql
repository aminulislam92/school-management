-- A teacher's comment on one student's result (comment-only assessment, e.g. Play–KG).
CREATE TABLE `ResultRemark` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `batchId` INTEGER NOT NULL,
    `enrollmentId` INTEGER NOT NULL,
    `text` VARCHAR(500) NOT NULL,
    `updatedById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ResultRemark_schoolId_idx`(`schoolId`),
    UNIQUE INDEX `ResultRemark_batchId_enrollmentId_key`(`batchId`, `enrollmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ResultRemark` ADD CONSTRAINT `ResultRemark_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ResultRemark` ADD CONSTRAINT `ResultRemark_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `ResultBatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ResultRemark` ADD CONSTRAINT `ResultRemark_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `Enrollment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ResultRemark` ADD CONSTRAINT `ResultRemark_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
