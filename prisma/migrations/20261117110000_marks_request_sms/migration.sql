-- SMS to staff about marks entry requests: a new SMS kind and the school's switch.
ALTER TABLE `SmsMessage` MODIFY `purpose` ENUM('OTP', 'ABSENT', 'RECEIPT', 'DUE_REMINDER', 'RESULT', 'NOTICE', 'BULK', 'SYSTEM', 'ADMISSION', 'STAFF') NOT NULL;

ALTER TABLE `SchoolSetting` ADD COLUMN `smsOnMarksRequest` BOOLEAN NOT NULL DEFAULT true;
