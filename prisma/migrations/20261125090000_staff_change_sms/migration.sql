-- T11.5: SMS about a staff member's profile change requests (and a changed salary account)
ALTER TABLE `SchoolSetting` ADD COLUMN `smsOnProfileChange` BOOLEAN NOT NULL DEFAULT true;
