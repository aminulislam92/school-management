-- The credit line at the bottom of every school's website, with a link (set by the super admin)
ALTER TABLE `PlatformSetting` ADD COLUMN `footerCreditOn` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `footerCreditText` VARCHAR(80) NOT NULL DEFAULT 'Designed & Developed by',
    ADD COLUMN `footerCreditName` VARCHAR(60) NOT NULL DEFAULT 'Diverce IT',
    ADD COLUMN `footerCreditUrl` VARCHAR(200) NULL DEFAULT 'https://diverceit.com';
