-- T16.5: books lent and returned; a staff member's late fine points to its loan
ALTER TABLE `LibraryDue` ADD COLUMN `loanId` INTEGER NULL;

CREATE TABLE `BookLoan` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `copyId` INTEGER NOT NULL,
    `cardId` INTEGER NOT NULL,
    `studentId` INTEGER NULL,
    `staffId` INTEGER NULL,
    `issuedOn` DATE NOT NULL,
    `dueOn` DATE NOT NULL,
    `returnedOn` DATE NULL,
    `lateDays` INTEGER NULL,
    `fineAmount` DECIMAL(10, 2) NULL,
    `fineWaived` BOOLEAN NOT NULL DEFAULT false,
    `waiveReason` VARCHAR(200) NULL,
    `fineInvoiceId` INTEGER NULL,
    `issuedById` INTEGER NOT NULL,
    `returnedById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `BookLoan_schoolId_returnedOn_dueOn_idx`(`schoolId`, `returnedOn`, `dueOn`),
    INDEX `BookLoan_copyId_returnedOn_idx`(`copyId`, `returnedOn`),
    INDEX `BookLoan_cardId_returnedOn_idx`(`cardId`, `returnedOn`),
    INDEX `BookLoan_studentId_returnedOn_idx`(`studentId`, `returnedOn`),
    INDEX `BookLoan_staffId_returnedOn_idx`(`staffId`, `returnedOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `LibraryDue` ADD CONSTRAINT `LibraryDue_loanId_fkey` FOREIGN KEY (`loanId`) REFERENCES `BookLoan`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `BookLoan` ADD CONSTRAINT `BookLoan_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `BookLoan` ADD CONSTRAINT `BookLoan_copyId_fkey` FOREIGN KEY (`copyId`) REFERENCES `BookCopy`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `BookLoan` ADD CONSTRAINT `BookLoan_cardId_fkey` FOREIGN KEY (`cardId`) REFERENCES `LibraryCard`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `BookLoan` ADD CONSTRAINT `BookLoan_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `Student`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `BookLoan` ADD CONSTRAINT `BookLoan_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `BookLoan` ADD CONSTRAINT `BookLoan_issuedById_fkey` FOREIGN KEY (`issuedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `BookLoan` ADD CONSTRAINT `BookLoan_returnedById_fkey` FOREIGN KEY (`returnedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
