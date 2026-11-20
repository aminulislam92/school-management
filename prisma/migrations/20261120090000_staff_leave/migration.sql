-- Staff leave (T8): the kinds of leave with a yearly quota, applications and the admin's decision,
-- and the school's switch for the SMS about them.
CREATE TABLE `LeaveType` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `nameBn` VARCHAR(60) NOT NULL,
    `nameEn` VARCHAR(60) NOT NULL,
    `daysPerYear` INTEGER NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `LeaveType_schoolId_nameEn_key`(`schoolId`, `nameEn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LeaveRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `typeId` INTEGER NOT NULL,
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

    INDEX `LeaveRequest_schoolId_status_idx`(`schoolId`, `status`),
    INDEX `LeaveRequest_staffId_from_idx`(`staffId`, `from`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `LeaveType` ADD CONSTRAINT `LeaveType_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_typeId_fkey` FOREIGN KEY (`typeId`) REFERENCES `LeaveType`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `SchoolSetting` ADD COLUMN `smsOnLeaveRequest` BOOLEAN NOT NULL DEFAULT true;

-- every school that already exists gets the same kinds of leave as a new one (DEFAULT_LEAVE_TYPES)
INSERT INTO `LeaveType` (`schoolId`, `nameBn`, `nameEn`, `daysPerYear`, `isActive`, `sortOrder`)
SELECT `id`, 'নৈমিত্তিক ছুটি', 'Casual leave', 20, true, 1 FROM `School`;
INSERT INTO `LeaveType` (`schoolId`, `nameBn`, `nameEn`, `daysPerYear`, `isActive`, `sortOrder`)
SELECT `id`, 'অসুস্থতাজনিত ছুটি', 'Sick leave', NULL, true, 2 FROM `School`;
INSERT INTO `LeaveType` (`schoolId`, `nameBn`, `nameEn`, `daysPerYear`, `isActive`, `sortOrder`)
SELECT `id`, 'মাতৃত্বকালীন ছুটি', 'Maternity leave', NULL, true, 3 FROM `School`;
INSERT INTO `LeaveType` (`schoolId`, `nameBn`, `nameEn`, `daysPerYear`, `isActive`, `sortOrder`)
SELECT `id`, 'বিনা বেতনে ছুটি', 'Leave without pay', NULL, true, 4 FROM `School`;
INSERT INTO `LeaveType` (`schoolId`, `nameBn`, `nameEn`, `daysPerYear`, `isActive`, `sortOrder`)
SELECT `id`, 'অন্যান্য ছুটি', 'Other leave', NULL, true, 5 FROM `School`;
