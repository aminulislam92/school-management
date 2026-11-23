-- T6.13: the platform's mail server, set by the super admin (the password sealed)
ALTER TABLE `PlatformSetting` ADD COLUMN `smtpHost` VARCHAR(255) NULL,
    ADD COLUMN `smtpPort` INTEGER NULL,
    ADD COLUMN `smtpSecurity` VARCHAR(10) NULL,
    ADD COLUMN `smtpUser` VARCHAR(255) NULL,
    ADD COLUMN `smtpPassEnc` TEXT NULL,
    ADD COLUMN `smtpFrom` VARCHAR(255) NULL,
    ADD COLUMN `smtpFromName` VARCHAR(60) NULL,
    ADD COLUMN `smtpTestedAt` DATETIME(3) NULL,
    ADD COLUMN `smtpTestOk` BOOLEAN NULL;
