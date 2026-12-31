-- CreateTable
CREATE TABLE `StudentEntryForm` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `sessionId` INTEGER NOT NULL,
    `classId` INTEGER NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `isOpen` BOOLEAN NOT NULL DEFAULT true,
    `closesOn` DATE NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StudentEntryForm_code_key`(`code`),
    INDEX `StudentEntryForm_schoolId_idx`(`schoolId`),
    UNIQUE INDEX `StudentEntryForm_sessionId_classId_key`(`sessionId`, `classId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StudentEntry` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `formId` INTEGER NOT NULL,
    `entryNo` INTEGER NOT NULL,
    `token` VARCHAR(40) NOT NULL,
    `status` ENUM('PENDING', 'RETURNED', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `sectionId` INTEGER NOT NULL,
    `roll` INTEGER NOT NULL,
    `nameBn` VARCHAR(100) NOT NULL,
    `nameEn` VARCHAR(100) NOT NULL,
    `fatherName` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(11) NOT NULL,
    `dateOfBirth` DATE NOT NULL,
    `birthRegNo` VARCHAR(17) NULL,
    `values` JSON NOT NULL,
    `photoKey` VARCHAR(191) NULL,
    `note` VARCHAR(300) NULL,
    `studentId` INTEGER NULL,
    `decidedById` INTEGER NULL,
    `decidedAt` DATETIME(3) NULL,
    `ip` VARCHAR(45) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StudentEntry_token_key`(`token`),
    UNIQUE INDEX `StudentEntry_studentId_key`(`studentId`),
    INDEX `StudentEntry_formId_status_idx`(`formId`, `status`),
    INDEX `StudentEntry_formId_sectionId_roll_idx`(`formId`, `sectionId`, `roll`),
    UNIQUE INDEX `StudentEntry_schoolId_entryNo_key`(`schoolId`, `entryNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `StudentEntryForm` ADD CONSTRAINT `StudentEntryForm_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentEntryForm` ADD CONSTRAINT `StudentEntryForm_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `AcademicSession`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentEntryForm` ADD CONSTRAINT `StudentEntryForm_classId_fkey` FOREIGN KEY (`classId`) REFERENCES `SchoolClass`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentEntry` ADD CONSTRAINT `StudentEntry_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentEntry` ADD CONSTRAINT `StudentEntry_formId_fkey` FOREIGN KEY (`formId`) REFERENCES `StudentEntryForm`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentEntry` ADD CONSTRAINT `StudentEntry_sectionId_fkey` FOREIGN KEY (`sectionId`) REFERENCES `Section`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentEntry` ADD CONSTRAINT `StudentEntry_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `Student`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentEntry` ADD CONSTRAINT `StudentEntry_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

