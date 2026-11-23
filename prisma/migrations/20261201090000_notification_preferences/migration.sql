-- T14.6: the notification groups a person switched off
ALTER TABLE `User` ADD COLUMN `notificationsOff` JSON NULL;
