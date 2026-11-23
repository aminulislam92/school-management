-- T14.7: how long a login code / password reset code stays valid, set by the super admin
ALTER TABLE `PlatformSetting` ADD COLUMN `otpMinutes` INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN `resetCodeMinutes` INTEGER NOT NULL DEFAULT 10;

-- The schools' login-code SMS says the time from the setting ({minutes}) instead of a fixed "5"
-- (only rows still holding the old default text; the OTP text isn't editable by schools).
UPDATE `SmsTemplate` SET `bodyBn` = 'আপনার লগইন কোড {code}। {minutes} মিনিট বৈধ। কাউকে জানাবেন না।'
  WHERE `key` = 'OTP' AND `bodyBn` = 'আপনার লগইন কোড {code}। ৫ মিনিট বৈধ। কাউকে জানাবেন না।';
UPDATE `SmsTemplate` SET `bodyEn` = 'Your login code is {code}. Valid for {minutes} minutes. Do not share it.'
  WHERE `key` = 'OTP' AND `bodyEn` = 'Your login code is {code}. Valid for 5 minutes. Do not share it.';
