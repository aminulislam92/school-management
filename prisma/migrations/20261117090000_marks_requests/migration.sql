-- A teacher's request for a marks entry extension, and the admin's decision.
CREATE TABLE `MarksExtensionRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `examId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `sectionId` INTEGER NULL,
    `examSubjectId` INTEGER NULL,
    `reason` VARCHAR(300) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'DECLINED') NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `decidedById` INTEGER NULL,
    `decidedAt` DATETIME(3) NULL,
    `note` VARCHAR(200) NULL,
    `extensionId` INTEGER NULL,

    INDEX `MarksExtensionRequest_schoolId_status_idx`(`schoolId`, `status`),
    INDEX `MarksExtensionRequest_examId_staffId_idx`(`examId`, `staffId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `MarksExtensionRequest` ADD CONSTRAINT `MarksExtensionRequest_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `MarksExtensionRequest` ADD CONSTRAINT `MarksExtensionRequest_examId_fkey` FOREIGN KEY (`examId`) REFERENCES `Exam`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `MarksExtensionRequest` ADD CONSTRAINT `MarksExtensionRequest_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `MarksExtensionRequest` ADD CONSTRAINT `MarksExtensionRequest_sectionId_fkey` FOREIGN KEY (`sectionId`) REFERENCES `Section`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `MarksExtensionRequest` ADD CONSTRAINT `MarksExtensionRequest_examSubjectId_fkey` FOREIGN KEY (`examSubjectId`) REFERENCES `ExamSubject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `MarksExtensionRequest` ADD CONSTRAINT `MarksExtensionRequest_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
