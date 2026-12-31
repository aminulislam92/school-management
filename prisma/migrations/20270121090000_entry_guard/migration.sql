-- T28.9: guarding the student entry forms (device mark, limits, the guardian's mobile by SMS code)
ALTER TABLE `StudentEntryForm` ADD COLUMN `phoneCheck` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `StudentEntry` ADD COLUMN `device` VARCHAR(40) NULL;
CREATE INDEX `StudentEntry_schoolId_device_idx` ON `StudentEntry`(`schoolId`, `device`);
CREATE INDEX `StudentEntry_schoolId_phone_idx` ON `StudentEntry`(`schoolId`, `phone`);

CREATE TABLE `EntryPhoneCode` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `formId` INTEGER NOT NULL,
    `phone` VARCHAR(11) NOT NULL,
    `codeHash` VARCHAR(64) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `usedAt` DATETIME(3) NULL,
    `ip` VARCHAR(45) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `EntryPhoneCode_schoolId_phone_createdAt_idx`(`schoolId`, `phone`, `createdAt`),
    INDEX `EntryPhoneCode_schoolId_createdAt_idx`(`schoolId`, `createdAt`),
    INDEX `EntryPhoneCode_schoolId_ip_createdAt_idx`(`schoolId`, `ip`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `EntryPhoneCode` ADD CONSTRAINT `EntryPhoneCode_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `EntryPhoneCode` ADD CONSTRAINT `EntryPhoneCode_formId_fkey` FOREIGN KEY (`formId`) REFERENCES `StudentEntryForm`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
