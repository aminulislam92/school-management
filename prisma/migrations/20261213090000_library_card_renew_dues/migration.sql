-- T16.3: a card's renewal date; what staff owe the library
ALTER TABLE `LibraryCard` ADD COLUMN `renewedOn` DATE NULL;

CREATE TABLE `LibraryDue` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `kind` VARCHAR(10) NOT NULL,
    `description` VARCHAR(200) NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `status` VARCHAR(8) NOT NULL DEFAULT 'DUE',
    `cardId` INTEGER NULL,
    `receiptNo` VARCHAR(40) NULL,
    `reason` VARCHAR(200) NULL,
    `settledAt` DATETIME(3) NULL,
    `settledById` INTEGER NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `LibraryDue_schoolId_status_idx`(`schoolId`, `status`),
    INDEX `LibraryDue_staffId_status_idx`(`staffId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `LibraryDue` ADD CONSTRAINT `LibraryDue_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LibraryDue` ADD CONSTRAINT `LibraryDue_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LibraryDue` ADD CONSTRAINT `LibraryDue_cardId_fkey` FOREIGN KEY (`cardId`) REFERENCES `LibraryCard`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `LibraryDue` ADD CONSTRAINT `LibraryDue_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LibraryDue` ADD CONSTRAINT `LibraryDue_settledById_fkey` FOREIGN KEY (`settledById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
