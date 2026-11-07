-- CreateTable
CREATE TABLE `AdmissionCircular` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `sessionId` INTEGER NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `notes` TEXT NULL,
    `applyFrom` DATETIME(3) NOT NULL,
    `applyTo` DATETIME(3) NOT NULL,
    `publishedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AdmissionCircular_schoolId_publishedAt_idx`(`schoolId`, `publishedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AdmissionSeat` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `circularId` INTEGER NOT NULL,
    `classId` INTEGER NOT NULL,
    `seats` INTEGER NOT NULL,
    `fee` DECIMAL(10, 2) NOT NULL,
    `selection` ENUM('LOTTERY', 'EXAM') NOT NULL DEFAULT 'LOTTERY',

    UNIQUE INDEX `AdmissionSeat_circularId_classId_key`(`circularId`, `classId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AdmissionApplication` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `circularId` INTEGER NOT NULL,
    `seatId` INTEGER NOT NULL,
    `appNo` VARCHAR(191) NOT NULL,
    `token` VARCHAR(191) NOT NULL,
    `status` ENUM('SUBMITTED', 'PAID', 'REJECTED', 'SELECTED', 'WAITING', 'NOT_SELECTED', 'ADMITTED') NOT NULL DEFAULT 'SUBMITTED',
    `nameBn` VARCHAR(191) NOT NULL,
    `nameEn` VARCHAR(191) NOT NULL,
    `dateOfBirth` DATE NOT NULL,
    `gender` ENUM('MALE', 'FEMALE', 'OTHER') NOT NULL,
    `religion` ENUM('ISLAM', 'HINDU', 'BUDDHIST', 'CHRISTIAN', 'OTHER') NOT NULL,
    `birthRegNo` VARCHAR(191) NOT NULL,
    `prevSchool` VARCHAR(191) NULL,
    `prevClass` VARCHAR(191) NULL,
    `fatherName` VARCHAR(191) NOT NULL,
    `motherName` VARCHAR(191) NOT NULL,
    `guardianRelation` ENUM('FATHER', 'MOTHER', 'OTHER') NOT NULL DEFAULT 'FATHER',
    `phone` VARCHAR(191) NOT NULL,
    `address` TEXT NOT NULL,
    `ip` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AdmissionApplication_token_key`(`token`),
    INDEX `AdmissionApplication_schoolId_phone_idx`(`schoolId`, `phone`),
    INDEX `AdmissionApplication_seatId_status_idx`(`seatId`, `status`),
    UNIQUE INDEX `AdmissionApplication_circularId_birthRegNo_key`(`circularId`, `birthRegNo`),
    UNIQUE INDEX `AdmissionApplication_schoolId_appNo_key`(`schoolId`, `appNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AdmissionCircular` ADD CONSTRAINT `AdmissionCircular_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionCircular` ADD CONSTRAINT `AdmissionCircular_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `AcademicSession`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionSeat` ADD CONSTRAINT `AdmissionSeat_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionSeat` ADD CONSTRAINT `AdmissionSeat_circularId_fkey` FOREIGN KEY (`circularId`) REFERENCES `AdmissionCircular`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionSeat` ADD CONSTRAINT `AdmissionSeat_classId_fkey` FOREIGN KEY (`classId`) REFERENCES `SchoolClass`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionApplication` ADD CONSTRAINT `AdmissionApplication_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionApplication` ADD CONSTRAINT `AdmissionApplication_circularId_fkey` FOREIGN KEY (`circularId`) REFERENCES `AdmissionCircular`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdmissionApplication` ADD CONSTRAINT `AdmissionApplication_seatId_fkey` FOREIGN KEY (`seatId`) REFERENCES `AdmissionSeat`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

