-- T16.1: the library's books and their copies (accession numbers)
CREATE TABLE `Book` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `title` VARCHAR(300) NOT NULL,
    `author` VARCHAR(200) NULL,
    `publisher` VARCHAR(200) NULL,
    `edition` VARCHAR(40) NULL,
    `year` INTEGER NULL,
    `isbn` VARCHAR(13) NULL,
    `language` VARCHAR(5) NULL,
    `category` VARCHAR(80) NULL,
    `price` DECIMAL(10, 2) NULL,
    `notes` VARCHAR(500) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Book_schoolId_title_idx`(`schoolId`, `title`),
    INDEX `Book_schoolId_isbn_idx`(`schoolId`, `isbn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `BookCopy` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `bookId` INTEGER NOT NULL,
    `accessionNo` VARCHAR(30) NOT NULL,
    `shelf` VARCHAR(40) NULL,
    `condition` VARCHAR(10) NOT NULL DEFAULT 'GOOD',
    `status` VARCHAR(12) NOT NULL DEFAULT 'AVAILABLE',
    `source` VARCHAR(10) NULL,
    `acquiredOn` DATE NULL,
    `notes` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `BookCopy_bookId_status_idx`(`bookId`, `status`),
    UNIQUE INDEX `BookCopy_schoolId_accessionNo_key`(`schoolId`, `accessionNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Book` ADD CONSTRAINT `Book_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `BookCopy` ADD CONSTRAINT `BookCopy_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `BookCopy` ADD CONSTRAINT `BookCopy_bookId_fkey` FOREIGN KEY (`bookId`) REFERENCES `Book`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
