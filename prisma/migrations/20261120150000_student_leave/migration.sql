-- Student leave (T8.6): a guardian's application, the class teacher's or admin's decision,
-- and the school's switch for the SMS about it.
CREATE TABLE `StudentLeave` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `enrollmentId` INTEGER NOT NULL,
    `from` DATE NOT NULL,
    `to` DATE NOT NULL,
    `days` INTEGER NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'DECLINED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `requestedById` INTEGER NOT NULL,
    `decidedById` INTEGER NULL,
    `decidedAt` DATETIME(3) NULL,
    `note` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `StudentLeave_schoolId_status_idx`(`schoolId`, `status`),
    INDEX `StudentLeave_enrollmentId_from_idx`(`enrollmentId`, `from`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `StudentLeave` ADD CONSTRAINT `StudentLeave_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StudentLeave` ADD CONSTRAINT `StudentLeave_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `Enrollment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StudentLeave` ADD CONSTRAINT `StudentLeave_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StudentLeave` ADD CONSTRAINT `StudentLeave_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `SchoolSetting` ADD COLUMN `smsOnStudentLeave` BOOLEAN NOT NULL DEFAULT true;

-- the guardian's SMS about it has its own purpose in the SMS log
ALTER TABLE `SmsMessage` MODIFY `purpose` ENUM('OTP', 'ABSENT', 'RECEIPT', 'DUE_REMINDER', 'RESULT', 'NOTICE', 'BULK', 'SYSTEM', 'ADMISSION', 'STAFF', 'LEAVE') NOT NULL;
