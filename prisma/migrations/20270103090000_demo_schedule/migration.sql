-- CreateTable
CREATE TABLE `DemoSchedule` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `isOn` BOOLEAN NOT NULL DEFAULT true,
    `mode` ENUM('DAILY', 'EVERY_HOURS', 'WEEKLY') NOT NULL DEFAULT 'DAILY',
    `time` VARCHAR(5) NOT NULL DEFAULT '03:30',
    `everyHours` INTEGER NOT NULL DEFAULT 12,
    `weekday` INTEGER NOT NULL DEFAULT 5,
    `steps` JSON NULL,
    `nextRunAt` DATETIME(3) NULL,
    `runningSince` DATETIME(3) NULL,
    `lastRunAt` DATETIME(3) NULL,
    `lastOk` BOOLEAN NULL,
    `lastNote` TEXT NULL,
    `alertSeenAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `DemoSchedule_isOn_nextRunAt_idx`(`isOn`, `nextRunAt`),
    UNIQUE INDEX `DemoSchedule_schoolId_key`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `DemoSchedule` ADD CONSTRAINT `DemoSchedule_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
