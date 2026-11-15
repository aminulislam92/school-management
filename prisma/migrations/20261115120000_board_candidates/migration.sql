-- AlterTable
ALTER TABLE `Enrollment` MODIFY `status` ENUM('ACTIVE', 'PROMOTED', 'DETAINED', 'LEFT', 'GRADUATED', 'IRREGULAR') NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE `BoardCandidate` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `enrollmentId` INTEGER NOT NULL,
    `exam` ENUM('SSC', 'HSC') NOT NULL,
    `examYear` INTEGER NOT NULL,
    `kind` ENUM('FAILED', 'NOT_SAT', 'IMPROVEMENT', 'EXPELLED') NOT NULL,
    `prevYear` INTEGER NULL,
    `prevRoll` VARCHAR(12) NULL,
    `prevGpa` DECIMAL(3, 2) NULL,
    `regNo` VARCHAR(12) NULL,
    `regSession` VARCHAR(9) NULL,
    `allSubjects` BOOLEAN NOT NULL DEFAULT false,
    `stage` ENUM('APPLIED', 'FORM_FILLED', 'ADMIT_CARD', 'RESULT') NOT NULL DEFAULT 'APPLIED',
    `feeAmount` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `invoiceId` INTEGER NULL,
    `boardPassed` BOOLEAN NULL,
    `boardGpa` DECIMAL(3, 2) NULL,
    `note` VARCHAR(300) NULL,
    `convertedFromRegular` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BoardCandidate_enrollmentId_key`(`enrollmentId`),
    UNIQUE INDEX `BoardCandidate_invoiceId_key`(`invoiceId`),
    INDEX `BoardCandidate_schoolId_exam_examYear_idx`(`schoolId`, `exam`, `examYear`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BoardCandidateSubject` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `candidateId` INTEGER NOT NULL,
    `subjectId` INTEGER NOT NULL,

    INDEX `BoardCandidateSubject_schoolId_idx`(`schoolId`),
    UNIQUE INDEX `BoardCandidateSubject_candidateId_subjectId_key`(`candidateId`, `subjectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BoardFeeRule` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `exam` ENUM('SSC', 'HSC') NOT NULL,
    `kind` ENUM('FAILED', 'NOT_SAT', 'IMPROVEMENT', 'EXPELLED') NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `perSubject` DECIMAL(10, 2) NOT NULL DEFAULT 0,

    UNIQUE INDEX `BoardFeeRule_schoolId_exam_kind_key`(`schoolId`, `exam`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `BoardCandidate` ADD CONSTRAINT `BoardCandidate_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BoardCandidate` ADD CONSTRAINT `BoardCandidate_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `Enrollment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BoardCandidateSubject` ADD CONSTRAINT `BoardCandidateSubject_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BoardCandidateSubject` ADD CONSTRAINT `BoardCandidateSubject_candidateId_fkey` FOREIGN KEY (`candidateId`) REFERENCES `BoardCandidate`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BoardCandidateSubject` ADD CONSTRAINT `BoardCandidateSubject_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BoardFeeRule` ADD CONSTRAINT `BoardFeeRule_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

