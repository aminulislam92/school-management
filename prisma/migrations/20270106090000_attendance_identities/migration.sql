-- CreateTable
CREATE TABLE `AttendanceIdentity` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `pin` INTEGER NOT NULL,
    `staffId` INTEGER NULL,
    `studentId` INTEGER NULL,
    `cardNo` VARCHAR(20) NULL,
    `hasFinger` BOOLEAN NOT NULL DEFAULT false,
    `hasFace` BOOLEAN NOT NULL DEFAULT false,
    `hasPalm` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AttendanceIdentity_staffId_key`(`staffId`),
    UNIQUE INDEX `AttendanceIdentity_studentId_key`(`studentId`),
    UNIQUE INDEX `AttendanceIdentity_schoolId_pin_key`(`schoolId`, `pin`),
    UNIQUE INDEX `AttendanceIdentity_schoolId_cardNo_key`(`schoolId`, `cardNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeviceUser` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `deviceId` INTEGER NOT NULL,
    `pin` INTEGER NOT NULL,
    `name` VARCHAR(24) NOT NULL,
    `cardNo` VARCHAR(20) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DeviceUser_deviceId_pin_key`(`deviceId`, `pin`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AttendanceIdentity` ADD CONSTRAINT `AttendanceIdentity_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttendanceIdentity` ADD CONSTRAINT `AttendanceIdentity_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttendanceIdentity` ADD CONSTRAINT `AttendanceIdentity_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `Student`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeviceUser` ADD CONSTRAINT `DeviceUser_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeviceUser` ADD CONSTRAINT `DeviceUser_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `AttendanceDevice`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
