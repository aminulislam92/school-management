-- CreateTable
CREATE TABLE `EnrollmentSubject` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `enrollmentId` INTEGER NOT NULL,
    `subjectId` INTEGER NOT NULL,

    INDEX `EnrollmentSubject_schoolId_idx`(`schoolId`),
    UNIQUE INDEX `EnrollmentSubject_enrollmentId_subjectId_key`(`enrollmentId`, `subjectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `EnrollmentSubject` ADD CONSTRAINT `EnrollmentSubject_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnrollmentSubject` ADD CONSTRAINT `EnrollmentSubject_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `Enrollment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnrollmentSubject` ADD CONSTRAINT `EnrollmentSubject_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
