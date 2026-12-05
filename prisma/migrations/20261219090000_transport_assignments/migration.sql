-- T17.2: who rides which route this year, from which stop; a stop riders once used is switched off, not deleted
ALTER TABLE `RouteStop` ADD COLUMN `isActive` BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE `TransportAssignment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `enrollmentId` INTEGER NOT NULL,
    `routeId` INTEGER NOT NULL,
    `stopId` INTEGER NOT NULL,
    `startedOn` DATE NOT NULL,
    `endedOn` DATE NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    `note` VARCHAR(200) NULL,
    `createdById` INTEGER NOT NULL,
    `endedById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TransportAssignment_schoolId_routeId_status_idx`(`schoolId`, `routeId`, `status`),
    INDEX `TransportAssignment_enrollmentId_status_idx`(`enrollmentId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `TransportAssignment` ADD CONSTRAINT `TransportAssignment_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportAssignment` ADD CONSTRAINT `TransportAssignment_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `Enrollment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportAssignment` ADD CONSTRAINT `TransportAssignment_routeId_fkey` FOREIGN KEY (`routeId`) REFERENCES `TransportRoute`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportAssignment` ADD CONSTRAINT `TransportAssignment_stopId_fkey` FOREIGN KEY (`stopId`) REFERENCES `RouteStop`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportAssignment` ADD CONSTRAINT `TransportAssignment_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportAssignment` ADD CONSTRAINT `TransportAssignment_endedById_fkey` FOREIGN KEY (`endedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
