-- AlterTable
ALTER TABLE `ClassSubject` ADD COLUMN `fourthOnly` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `ElectiveRule` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `classId` INTEGER NOT NULL,
    `groupId` INTEGER NULL,
    `pick` INTEGER NOT NULL,
    `fourthRequired` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ElectiveRule_schoolId_idx`(`schoolId`),
    UNIQUE INDEX `ElectiveRule_classId_groupId_key`(`classId`, `groupId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ElectiveRule` ADD CONSTRAINT `ElectiveRule_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ElectiveRule` ADD CONSTRAINT `ElectiveRule_classId_fkey` FOREIGN KEY (`classId`) REFERENCES `SchoolClass`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ElectiveRule` ADD CONSTRAINT `ElectiveRule_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `Group`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

