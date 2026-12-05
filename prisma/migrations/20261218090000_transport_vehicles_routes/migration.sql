-- T17.1: school vehicles, routes and their stops
CREATE TABLE `Vehicle` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `number` VARCHAR(40) NOT NULL,
    `kind` VARCHAR(10) NOT NULL DEFAULT 'BUS',
    `seats` INTEGER NOT NULL,
    `driverName` VARCHAR(100) NULL,
    `driverPhone` VARCHAR(15) NULL,
    `helperName` VARCHAR(100) NULL,
    `helperPhone` VARCHAR(15) NULL,
    `fitnessUntil` DATE NULL,
    `taxTokenUntil` DATE NULL,
    `routePermitUntil` DATE NULL,
    `insuranceUntil` DATE NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `notes` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Vehicle_schoolId_number_key`(`schoolId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `TransportRoute` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `vehicleId` INTEGER NULL,
    `morningStart` VARCHAR(5) NULL,
    `afternoonStart` VARCHAR(5) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `notes` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `TransportRoute_schoolId_name_key`(`schoolId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `RouteStop` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `routeId` INTEGER NOT NULL,
    `position` INTEGER NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `morningTime` VARCHAR(5) NULL,
    `afternoonTime` VARCHAR(5) NULL,

    INDEX `RouteStop_routeId_position_idx`(`routeId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Vehicle` ADD CONSTRAINT `Vehicle_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportRoute` ADD CONSTRAINT `TransportRoute_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TransportRoute` ADD CONSTRAINT `TransportRoute_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `RouteStop` ADD CONSTRAINT `RouteStop_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `School`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `RouteStop` ADD CONSTRAINT `RouteStop_routeId_fkey` FOREIGN KEY (`routeId`) REFERENCES `TransportRoute`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
