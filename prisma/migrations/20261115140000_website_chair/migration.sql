-- The managing committee's / governing body's president's message and photo on the school's home page
ALTER TABLE `SchoolWebsite` ADD COLUMN `chairName` VARCHAR(191) NULL,
    ADD COLUMN `chairTitle` VARCHAR(191) NULL,
    ADD COLUMN `chairMessage` TEXT NULL,
    ADD COLUMN `chairPhotoUrl` VARCHAR(191) NULL;
