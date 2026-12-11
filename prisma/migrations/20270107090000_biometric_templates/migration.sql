-- AlterTable
ALTER TABLE `TimeAttendanceSetting` ADD COLUMN `bioSync` BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE `BiometricTemplate` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `identityId` INTEGER NOT NULL,
    `kind` VARCHAR(10) NOT NULL,
    `slotKey` VARCHAR(40) NOT NULL,
    `what` VARCHAR(10) NOT NULL,
    `fields` JSON NOT NULL,
    `sealed` MEDIUMTEXT NOT NULL,
    `hash` CHAR(64) NOT NULL,
    `sourceDeviceId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BiometricTemplate_identityId_kind_slotKey_key`(`identityId`, `kind`, `slotKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeviceTemplate` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `deviceId` INTEGER NOT NULL,
    `templateId` INTEGER NOT NULL,
    `hash` CHAR(64) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DeviceTemplate_deviceId_templateId_key`(`deviceId`, `templateId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `BiometricTemplate` ADD CONSTRAINT `BiometricTemplate_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BiometricTemplate` ADD CONSTRAINT `BiometricTemplate_identityId_fkey` FOREIGN KEY (`identityId`) REFERENCES `AttendanceIdentity`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeviceTemplate` ADD CONSTRAINT `DeviceTemplate_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeviceTemplate` ADD CONSTRAINT `DeviceTemplate_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `AttendanceDevice`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeviceTemplate` ADD CONSTRAINT `DeviceTemplate_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `BiometricTemplate`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
