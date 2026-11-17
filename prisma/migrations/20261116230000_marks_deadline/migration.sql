-- Marks entry deadline per exam, and the admin's extensions for single teachers.
ALTER TABLE `Exam` ADD COLUMN `marksDeadline` DATETIME(3) NULL;

CREATE TABLE `MarksExtension` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `examId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `sectionId` INTEGER NULL,
    `examSubjectId` INTEGER NULL,
    `until` DATETIME(3) NOT NULL,
    `reason` VARCHAR(200) NOT NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MarksExtension_schoolId_examId_idx`(`schoolId`, `examId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `MarksExtension` ADD CONSTRAINT `MarksExtension_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `MarksExtension` ADD CONSTRAINT `MarksExtension_examId_fkey` FOREIGN KEY (`examId`) REFERENCES `Exam`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `MarksExtension` ADD CONSTRAINT `MarksExtension_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `MarksExtension` ADD CONSTRAINT `MarksExtension_sectionId_fkey` FOREIGN KEY (`sectionId`) REFERENCES `Section`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `MarksExtension` ADD CONSTRAINT `MarksExtension_examSubjectId_fkey` FOREIGN KEY (`examSubjectId`) REFERENCES `ExamSubject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `MarksExtension` ADD CONSTRAINT `MarksExtension_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
