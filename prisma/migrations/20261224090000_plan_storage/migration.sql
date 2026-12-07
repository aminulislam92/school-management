-- T18.2: how much a school on the plan may store (MB; NULL = no limit)
ALTER TABLE `Plan` ADD COLUMN `storageMb` INTEGER NULL;

-- The agreed starting limits for plans with these names (the super admin changes them on the plan page)
UPDATE `Plan` SET `storageMb` = 500 WHERE LOWER(`name`) IN ('basic', 'বেসিক');
UPDATE `Plan` SET `storageMb` = 2048 WHERE LOWER(`name`) IN ('standard', 'স্ট্যান্ডার্ড');
UPDATE `Plan` SET `storageMb` = 10240 WHERE LOWER(`name`) IN ('premium', 'প্রিমিয়াম');
