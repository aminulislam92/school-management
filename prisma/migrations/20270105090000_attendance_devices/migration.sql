-- CreateTable
CREATE TABLE `AttendanceDevice` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `serial` VARCHAR(40) NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `audience` ENUM('STAFF', 'STUDENTS', 'ALL') NOT NULL DEFAULT 'ALL',
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastSeenAt` DATETIME(3) NULL,
    `lastIp` VARCHAR(45) NULL,
    `info` VARCHAR(300) NULL,
    `userCount` INTEGER NULL,
    `fpCount` INTEGER NULL,
    `faceCount` INTEGER NULL,
    `attStamp` VARCHAR(20) NOT NULL DEFAULT '0',
    `opStamp` VARCHAR(20) NOT NULL DEFAULT '0',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AttendanceDevice_serial_key`(`serial`),
    INDEX `AttendanceDevice_schoolId_idx`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttendancePunch` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `deviceId` INTEGER NOT NULL,
    `pin` VARCHAR(20) NOT NULL,
    `punchedAt` DATETIME(3) NOT NULL,
    `verify` INTEGER NOT NULL,
    `method` VARCHAR(10) NULL,
    `state` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AttendancePunch_schoolId_punchedAt_idx`(`schoolId`, `punchedAt`),
    UNIQUE INDEX `AttendancePunch_deviceId_pin_punchedAt_key`(`deviceId`, `pin`, `punchedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeviceCommand` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `deviceId` INTEGER NOT NULL,
    `command` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `sentAt` DATETIME(3) NULL,
    `doneAt` DATETIME(3) NULL,
    `returnCode` INTEGER NULL,

    INDEX `DeviceCommand_deviceId_doneAt_sentAt_idx`(`deviceId`, `doneAt`, `sentAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AttendanceDevice` ADD CONSTRAINT `AttendanceDevice_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttendancePunch` ADD CONSTRAINT `AttendancePunch_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttendancePunch` ADD CONSTRAINT `AttendancePunch_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `AttendanceDevice`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeviceCommand` ADD CONSTRAINT `DeviceCommand_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeviceCommand` ADD CONSTRAINT `DeviceCommand_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `AttendanceDevice`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
