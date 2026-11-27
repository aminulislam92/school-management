-- T15.1: class plans (daily or weekly), the school's settings for them
ALTER TABLE `SchoolSetting` ADD COLUMN `lessonPlanMode` VARCHAR(8) NOT NULL DEFAULT 'WEEKLY',
    ADD COLUMN `lessonPlanApproval` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `lessonPlanShowFull` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE `LessonPlan` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `sessionId` INTEGER NOT NULL,
    `sectionId` INTEGER NOT NULL,
    `subjectId` INTEGER NOT NULL,
    `kind` VARCHAR(8) NOT NULL,
    `date` DATE NOT NULL,
    `topic` VARCHAR(300) NOT NULL,
    `outcomes` TEXT NULL,
    `method` TEXT NULL,
    `materials` TEXT NULL,
    `assessment` TEXT NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
    `authorId` INTEGER NOT NULL,
    `reviewedById` INTEGER NULL,
    `reviewNote` VARCHAR(500) NULL,
    `submittedAt` DATETIME(3) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `publishedAt` DATETIME(3) NULL,
    `taught` VARCHAR(10) NULL,
    `taughtNote` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `LessonPlan_schoolId_status_date_idx`(`schoolId`, `status`, `date`),
    UNIQUE INDEX `LessonPlan_sectionId_subjectId_kind_date_key`(`sectionId`, `subjectId`, `kind`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `LessonPlan` ADD CONSTRAINT `LessonPlan_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LessonPlan` ADD CONSTRAINT `LessonPlan_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `AcademicSession`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LessonPlan` ADD CONSTRAINT `LessonPlan_sectionId_fkey` FOREIGN KEY (`sectionId`) REFERENCES `Section`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LessonPlan` ADD CONSTRAINT `LessonPlan_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LessonPlan` ADD CONSTRAINT `LessonPlan_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LessonPlan` ADD CONSTRAINT `LessonPlan_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
