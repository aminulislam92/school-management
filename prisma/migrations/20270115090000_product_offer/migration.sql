-- The product website's offer pop-up, set by the super admin: on or off, its heading and words
-- (empty: the default ones) and its last day (empty: no end).
ALTER TABLE `PlatformSetting`
  ADD COLUMN `offerOn` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `offerTitle` VARCHAR(100) NULL,
  ADD COLUMN `offerBody` VARCHAR(400) NULL,
  ADD COLUMN `offerEndsAt` DATE NULL;
