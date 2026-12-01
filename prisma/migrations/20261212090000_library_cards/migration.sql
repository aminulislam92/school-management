-- T16.2: the library's rules, and library cards
CREATE TABLE `LibrarySetting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `cardMode` VARCHAR(10) NOT NULL DEFAULT 'SEPARATE',
    `validity` VARCHAR(10) NOT NULL DEFAULT 'SESSION',
    `validityMonths` INTEGER NOT NULL DEFAULT 12,
    `cardFee` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `lostCardFee` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `studentLimit` INTEGER NOT NULL DEFAULT 2,
    `classLimits` JSON NULL,
    `staffLimit` INTEGER NOT NULL DEFAULT 5,
    `studentLoanDays` INTEGER NOT NULL DEFAULT 14,
    `staffLoanDays` INTEGER NOT NULL DEFAULT 30,
    `finePerDay` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `staffFinePerDay` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `overdueBlocks` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `LibrarySetting_schoolId_key`(`schoolId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LibraryCard` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `studentId` INTEGER NULL,
    `staffId` INTEGER NULL,
    `issuedOn` DATE NOT NULL,
    `expiresOn` DATE NOT NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    `replacedById` INTEGER NULL,
    `note` VARCHAR(200) NULL,
    `issuedById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `LibraryCard_replacedById_key`(`replacedById`),
    INDEX `LibraryCard_schoolId_studentId_status_idx`(`schoolId`, `studentId`, `status`),
    INDEX `LibraryCard_schoolId_staffId_status_idx`(`schoolId`, `staffId`, `status`),
    UNIQUE INDEX `LibraryCard_schoolId_number_key`(`schoolId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `LibrarySetting` ADD CONSTRAINT `LibrarySetting_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LibraryCard` ADD CONSTRAINT `LibraryCard_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LibraryCard` ADD CONSTRAINT `LibraryCard_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `Student`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `LibraryCard` ADD CONSTRAINT `LibraryCard_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `LibraryCard` ADD CONSTRAINT `LibraryCard_issuedById_fkey` FOREIGN KEY (`issuedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LibraryCard` ADD CONSTRAINT `LibraryCard_replacedById_fkey` FOREIGN KEY (`replacedById`) REFERENCES `LibraryCard`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
