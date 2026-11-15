-- The school site's footer: office hours, map, Facebook page and YouTube channel
ALTER TABLE `SchoolWebsite` ADD COLUMN `officeHours` VARCHAR(80) NULL,
    ADD COLUMN `mapQuery` VARCHAR(200) NULL,
    ADD COLUMN `facebookUrl` VARCHAR(200) NULL,
    ADD COLUMN `youtubeUrl` VARCHAR(200) NULL;
