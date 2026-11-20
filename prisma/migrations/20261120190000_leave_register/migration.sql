-- Leave register (T8.7): the staff member's pay grade, a leave type's cut quota in the joining
-- year, and leave already taken before the school used the app ("জের").
ALTER TABLE `Staff` ADD COLUMN `grade` VARCHAR(20) NULL;
ALTER TABLE `LeaveType` ADD COLUMN `prorateFirstYear` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE `LeaveOpening` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `typeId` INTEGER NOT NULL,
    `year` INTEGER NOT NULL,
    `days` INTEGER NOT NULL,
    `note` VARCHAR(300) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `LeaveOpening_schoolId_year_idx`(`schoolId`, `year`),
    UNIQUE INDEX `LeaveOpening_staffId_typeId_year_key`(`staffId`, `typeId`, `year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `LeaveOpening` ADD CONSTRAINT `LeaveOpening_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveOpening` ADD CONSTRAINT `LeaveOpening_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveOpening` ADD CONSTRAINT `LeaveOpening_typeId_fkey` FOREIGN KEY (`typeId`) REFERENCES `LeaveType`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveOpening` ADD CONSTRAINT `LeaveOpening_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
