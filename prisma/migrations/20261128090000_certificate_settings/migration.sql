-- CreateTable
CREATE TABLE `CertificateSetting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `kind` ENUM('TC', 'TESTIMONIAL', 'STUDYING', 'CHARACTER', 'STAFF_EXPERIENCE', 'STAFF_SERVICE') NOT NULL,
    `prefix` VARCHAR(10) NULL,
    `texts` JSON NULL,
    `updatedAt` DATETIME(3) NOT NULL,
    `updatedById` INTEGER NULL,

    UNIQUE INDEX `CertificateSetting_schoolId_kind_key`(`schoolId`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CertificateLetterhead` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `noteBn` VARCHAR(150) NULL,
    `noteEn` VARCHAR(150) NULL,
    `signerBn` VARCHAR(60) NULL,
    `signerEn` VARCHAR(60) NULL,
    `updatedAt` DATETIME(3) NOT NULL,
    `updatedById` INTEGER NULL,

    UNIQUE INDEX `CertificateLetterhead_schoolId_key`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CertificateSetting` ADD CONSTRAINT `CertificateSetting_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CertificateLetterhead` ADD CONSTRAINT `CertificateLetterhead_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
