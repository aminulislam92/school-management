-- T28.11: each class's entry form sets how many entries one phone may send a day
ALTER TABLE `StudentEntryForm` ADD COLUMN `perDeviceDay` INTEGER NOT NULL DEFAULT 5;
