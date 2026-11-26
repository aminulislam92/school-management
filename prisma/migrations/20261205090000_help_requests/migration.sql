-- T6.16: a school admin's help requests to the platform, and the answers
CREATE TABLE `HelpRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `requestedById` INTEGER NOT NULL,
    `category` VARCHAR(20) NOT NULL,
    `subject` VARCHAR(150) NOT NULL,
    `body` TEXT NOT NULL,
    `contactPhone` VARCHAR(20) NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'OPEN',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `closedAt` DATETIME(3) NULL,

    INDEX `HelpRequest_status_updatedAt_idx`(`status`, `updatedAt`),
    UNIQUE INDEX `HelpRequest_schoolId_number_key`(`schoolId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `HelpReply` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` INTEGER NOT NULL,
    `authorId` INTEGER NOT NULL,
    `fromPlatform` BOOLEAN NOT NULL DEFAULT false,
    `body` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `HelpReply_requestId_createdAt_idx`(`requestId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `HelpRequest` ADD CONSTRAINT `HelpRequest_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HelpRequest` ADD CONSTRAINT `HelpRequest_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HelpReply` ADD CONSTRAINT `HelpReply_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `HelpRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `HelpReply` ADD CONSTRAINT `HelpReply_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
