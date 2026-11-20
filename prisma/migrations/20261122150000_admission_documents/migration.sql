-- T10.4: the papers of an application
ALTER TABLE `AdmissionSeat` ADD COLUMN `docs` JSON NULL;

CREATE TABLE `AdmissionDocument` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `applicationId` INTEGER NOT NULL,
    `kind` ENUM('BIRTH_REG', 'PREV_RESULT', 'TC', 'QUOTA_PROOF') NOT NULL,
    `fileKey` VARCHAR(200) NULL,
    `uploadedAt` DATETIME(3) NULL,
    `seenAt` DATETIME(3) NULL,
    `seenById` INTEGER NULL,

    INDEX `AdmissionDocument_schoolId_idx`(`schoolId`),
    UNIQUE INDEX `AdmissionDocument_applicationId_kind_key`(`applicationId`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `AdmissionDocument` ADD CONSTRAINT `AdmissionDocument_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `AdmissionDocument` ADD CONSTRAINT `AdmissionDocument_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `AdmissionApplication`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `AdmissionDocument` ADD CONSTRAINT `AdmissionDocument_seenById_fkey` FOREIGN KEY (`seenById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
