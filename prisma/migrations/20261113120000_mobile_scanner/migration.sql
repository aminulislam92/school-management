-- CreateTable
CREATE TABLE `ScanPairing` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `endedAt` DATETIME(3) NULL,

    UNIQUE INDEX `ScanPairing_tokenHash_key`(`tokenHash`),
    INDEX `ScanPairing_schoolId_userId_idx`(`schoolId`, `userId`),
    INDEX `ScanPairing_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ScanPhone` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `pairingId` INTEGER NOT NULL,
    `keyHash` CHAR(64) NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `removedAt` DATETIME(3) NULL,

    UNIQUE INDEX `ScanPhone_keyHash_key`(`keyHash`),
    INDEX `ScanPhone_pairingId_idx`(`pairingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ScanEvent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `pairingId` INTEGER NOT NULL,
    `phoneId` INTEGER NOT NULL,
    `code` VARCHAR(200) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ScanEvent_pairingId_id_idx`(`pairingId`, `id`),
    INDEX `ScanEvent_phoneId_createdAt_idx`(`phoneId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ScanPairing` ADD CONSTRAINT `ScanPairing_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ScanPairing` ADD CONSTRAINT `ScanPairing_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ScanPhone` ADD CONSTRAINT `ScanPhone_pairingId_fkey` FOREIGN KEY (`pairingId`) REFERENCES `ScanPairing`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ScanEvent` ADD CONSTRAINT `ScanEvent_pairingId_fkey` FOREIGN KEY (`pairingId`) REFERENCES `ScanPairing`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ScanEvent` ADD CONSTRAINT `ScanEvent_phoneId_fkey` FOREIGN KEY (`phoneId`) REFERENCES `ScanPhone`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

