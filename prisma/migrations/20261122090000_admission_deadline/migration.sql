-- T10.2: the last day for the chosen to get admitted
ALTER TABLE `AdmissionSeat` ADD COLUMN `admitBy` DATE NULL;
ALTER TABLE `AdmissionApplication` ADD COLUMN `admitBy` DATE NULL, ADD COLUMN `lapsedAt` DATETIME(3) NULL;
