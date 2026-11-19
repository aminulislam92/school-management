-- Maintenance mode (T7.10): the super admin's switch, a note and an expected end for the page.
ALTER TABLE `PlatformSetting` ADD COLUMN `maintenanceOn` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `maintenanceNote` VARCHAR(200) NULL,
    ADD COLUMN `maintenanceUntil` DATETIME(3) NULL;
