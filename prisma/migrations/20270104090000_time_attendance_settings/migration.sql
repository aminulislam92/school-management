-- AlterTable
ALTER TABLE `Staff` ADD COLUMN `dutyShift` ENUM('MORNING', 'DAY') NOT NULL DEFAULT 'MORNING';

-- CreateTable
CREATE TABLE `TimeAttendanceSetting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `morningStart` VARCHAR(5) NOT NULL DEFAULT '08:00',
    `morningEnd` VARCHAR(5) NOT NULL DEFAULT '13:00',
    `dayStart` VARCHAR(5) NOT NULL DEFAULT '12:30',
    `dayEnd` VARCHAR(5) NOT NULL DEFAULT '17:30',
    `graceMinutes` INTEGER NOT NULL DEFAULT 10,
    `halfDayAfterMinutes` INTEGER NOT NULL DEFAULT 0,
    `earlyLeaveMinutes` INTEGER NOT NULL DEFAULT 0,
    `lateToAbsent` INTEGER NOT NULL DEFAULT 0,
    `exitAfterMinutes` INTEGER NOT NULL DEFAULT 30,
    `studentMorningLate` VARCHAR(5) NOT NULL DEFAULT '08:15',
    `studentDayLate` VARCHAR(5) NOT NULL DEFAULT '12:45',
    `staffMethods` JSON NULL,
    `studentMethods` JSON NULL,
    `smsArrival` BOOLEAN NOT NULL DEFAULT false,
    `smsDeparture` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `TimeAttendanceSetting_schoolId_key`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `TimeAttendanceSetting` ADD CONSTRAINT `TimeAttendanceSetting_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
