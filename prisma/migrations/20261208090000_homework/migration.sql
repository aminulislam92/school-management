-- T15.7: homework for a section and subject, with a due date and one private file
CREATE TABLE `Homework` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `sessionId` INTEGER NOT NULL,
    `sectionId` INTEGER NOT NULL,
    `subjectId` INTEGER NOT NULL,
    `lessonPlanId` INTEGER NULL,
    `title` VARCHAR(200) NOT NULL,
    `details` TEXT NULL,
    `dueDate` DATE NOT NULL,
    `fileKey` VARCHAR(255) NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Homework_schoolId_sectionId_dueDate_idx`(`schoolId`, `sectionId`, `dueDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Homework` ADD CONSTRAINT `Homework_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Homework` ADD CONSTRAINT `Homework_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `AcademicSession`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Homework` ADD CONSTRAINT `Homework_sectionId_fkey` FOREIGN KEY (`sectionId`) REFERENCES `Section`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Homework` ADD CONSTRAINT `Homework_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Homework` ADD CONSTRAINT `Homework_lessonPlanId_fkey` FOREIGN KEY (`lessonPlanId`) REFERENCES `LessonPlan`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Homework` ADD CONSTRAINT `Homework_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
