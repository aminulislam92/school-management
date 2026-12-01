-- T15.8: the teacher's tick on who handed the homework in
CREATE TABLE `HomeworkCheck` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `homeworkId` INTEGER NOT NULL,
    `enrollmentId` INTEGER NOT NULL,
    `done` BOOLEAN NOT NULL,
    `checkedById` INTEGER NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `HomeworkCheck_schoolId_enrollmentId_idx`(`schoolId`, `enrollmentId`),
    UNIQUE INDEX `HomeworkCheck_homeworkId_enrollmentId_key`(`homeworkId`, `enrollmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `HomeworkCheck` ADD CONSTRAINT `HomeworkCheck_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HomeworkCheck` ADD CONSTRAINT `HomeworkCheck_homeworkId_fkey` FOREIGN KEY (`homeworkId`) REFERENCES `Homework`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HomeworkCheck` ADD CONSTRAINT `HomeworkCheck_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `Enrollment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HomeworkCheck` ADD CONSTRAINT `HomeworkCheck_checkedById_fkey` FOREIGN KEY (`checkedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
