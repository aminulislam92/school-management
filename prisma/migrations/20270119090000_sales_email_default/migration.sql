-- The product website's default contact email. A row already saved keeps its own email
-- (the super admin changes it in /super/settings).
-- AlterTable
ALTER TABLE `PlatformSetting` MODIFY `salesEmail` VARCHAR(120) NULL DEFAULT 'info@diverceit.com';

