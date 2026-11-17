-- How results treat fractional marks (kept as they are by default, so nothing changes for anyone).
ALTER TABLE `SchoolSetting` ADD COLUMN `marksRounding` ENUM('NONE', 'HALF_UP', 'UP') NOT NULL DEFAULT 'NONE';
