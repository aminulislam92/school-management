-- T11.1: the staff profile (PDS): who they are, their job, the salary account; exams passed,
-- trainings, earlier jobs, papers, and the changes a staff member asks for

-- AlterTable
ALTER TABLE `Staff` ADD COLUMN `fatherName` VARCHAR(100) NULL,
    ADD COLUMN `motherName` VARCHAR(100) NULL,
    ADD COLUMN `dateOfBirth` DATE NULL,
    ADD COLUMN `gender` ENUM('MALE', 'FEMALE', 'OTHER') NULL,
    ADD COLUMN `religion` ENUM('ISLAM', 'HINDU', 'BUDDHIST', 'CHRISTIAN', 'OTHER') NULL,
    ADD COLUMN `bloodGroup` ENUM('A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG') NULL,
    ADD COLUMN `maritalStatus` ENUM('SINGLE', 'MARRIED', 'WIDOWED', 'DIVORCED') NULL,
    ADD COLUMN `nid` VARCHAR(17) NULL,
    ADD COLUMN `tin` VARCHAR(12) NULL,
    ADD COLUMN `presentAddress` TEXT NULL,
    ADD COLUMN `permanentAddress` TEXT NULL,
    ADD COLUMN `presentPlace` JSON NULL,
    ADD COLUMN `permanentPlace` JSON NULL,
    ADD COLUMN `emergencyName` VARCHAR(100) NULL,
    ADD COLUMN `emergencyRelation` VARCHAR(50) NULL,
    ADD COLUMN `emergencyPhone` VARCHAR(14) NULL,
    ADD COLUMN `employmentType` ENUM('PERMANENT', 'TEMPORARY', 'PART_TIME', 'GUEST') NULL,
    ADD COLUMN `firstJoiningDate` DATE NULL,
    ADD COLUMN `retirementDate` DATE NULL,
    ADD COLUMN `mainSubjectId` INTEGER NULL,
    ADD COLUMN `mpo` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `mpoDate` DATE NULL,
    ADD COLUMN `ntrcaRegNo` VARCHAR(30) NULL,
    ADD COLUMN `ntrcaYear` INTEGER NULL,
    ADD COLUMN `ntrcaSubject` VARCHAR(80) NULL,
    ADD COLUMN `bankName` VARCHAR(80) NULL,
    ADD COLUMN `bankBranch` VARCHAR(80) NULL,
    ADD COLUMN `bankRouting` VARCHAR(9) NULL,
    ADD COLUMN `bankAccountName` VARCHAR(100) NULL,
    ADD COLUMN `bankAccountNo` VARCHAR(255) NULL,
    ADD COLUMN `bankAccountLast4` VARCHAR(4) NULL;

-- CreateTable
CREATE TABLE `StaffEducation` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `exam` VARCHAR(60) NOT NULL,
    `institution` VARCHAR(120) NOT NULL,
    `subject` VARCHAR(80) NULL,
    `year` INTEGER NOT NULL,
    `resultKind` ENUM('DIVISION', 'CLASS', 'GPA', 'CGPA', 'OTHER') NOT NULL,
    `result` VARCHAR(20) NOT NULL,
    `outOf` INTEGER NULL,
    `order` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StaffEducation_schoolId_idx`(`schoolId`),
    INDEX `StaffEducation_staffId_idx`(`staffId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StaffTraining` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `organizer` VARCHAR(150) NULL,
    `fromDate` DATE NULL,
    `toDate` DATE NULL,
    `days` INTEGER NULL,
    `order` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StaffTraining_schoolId_idx`(`schoolId`),
    INDEX `StaffTraining_staffId_idx`(`staffId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StaffExperience` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `institution` VARCHAR(150) NOT NULL,
    `designation` VARCHAR(80) NOT NULL,
    `fromDate` DATE NOT NULL,
    `toDate` DATE NULL,
    `order` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StaffExperience_schoolId_idx`(`schoolId`),
    INDEX `StaffExperience_staffId_idx`(`staffId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StaffDocument` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `kind` ENUM('CERTIFICATE', 'NID', 'APPOINTMENT', 'MPO', 'NTRCA', 'OTHER') NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `fileKey` VARCHAR(200) NOT NULL,
    `uploadedById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StaffDocument_schoolId_idx`(`schoolId`),
    INDEX `StaffDocument_staffId_idx`(`staffId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StaffChangeRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `staffId` INTEGER NOT NULL,
    `kind` ENUM('CONTACT', 'ADDRESS', 'EDUCATION', 'TRAINING') NOT NULL,
    `op` VARCHAR(10) NOT NULL,
    `rowId` INTEGER NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `status` ENUM('PENDING', 'APPROVED', 'DECLINED', 'WITHDRAWN') NOT NULL DEFAULT 'PENDING',
    `note` VARCHAR(300) NULL,
    `requestedById` INTEGER NOT NULL,
    `decidedById` INTEGER NULL,
    `decidedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StaffChangeRequest_schoolId_status_idx`(`schoolId`, `status`),
    INDEX `StaffChangeRequest_staffId_idx`(`staffId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Staff` ADD CONSTRAINT `Staff_mainSubjectId_fkey` FOREIGN KEY (`mainSubjectId`) REFERENCES `Subject`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `StaffEducation` ADD CONSTRAINT `StaffEducation_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StaffEducation` ADD CONSTRAINT `StaffEducation_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StaffTraining` ADD CONSTRAINT `StaffTraining_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StaffTraining` ADD CONSTRAINT `StaffTraining_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StaffExperience` ADD CONSTRAINT `StaffExperience_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StaffExperience` ADD CONSTRAINT `StaffExperience_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StaffDocument` ADD CONSTRAINT `StaffDocument_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StaffDocument` ADD CONSTRAINT `StaffDocument_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StaffDocument` ADD CONSTRAINT `StaffDocument_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `StaffChangeRequest` ADD CONSTRAINT `StaffChangeRequest_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StaffChangeRequest` ADD CONSTRAINT `StaffChangeRequest_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StaffChangeRequest` ADD CONSTRAINT `StaffChangeRequest_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StaffChangeRequest` ADD CONSTRAINT `StaffChangeRequest_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
