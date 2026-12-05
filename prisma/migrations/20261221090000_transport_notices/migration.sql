-- T17.4: messages to a route's families (bell, SMS when asked)
CREATE TABLE `TransportNotice` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `routeId` INTEGER NOT NULL,
    `stopId` INTEGER NULL,
    `body` VARCHAR(300) NOT NULL,
    `told` INTEGER NOT NULL DEFAULT 0,
    `smsQueued` INTEGER NOT NULL DEFAULT 0,
    `sentById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TransportNotice_schoolId_routeId_createdAt_idx`(`schoolId`, `routeId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `TransportNotice` ADD CONSTRAINT `TransportNotice_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportNotice` ADD CONSTRAINT `TransportNotice_routeId_fkey` FOREIGN KEY (`routeId`) REFERENCES `TransportRoute`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportNotice` ADD CONSTRAINT `TransportNotice_stopId_fkey` FOREIGN KEY (`stopId`) REFERENCES `RouteStop`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `TransportNotice` ADD CONSTRAINT `TransportNotice_sentById_fkey` FOREIGN KEY (`sentById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
