-- T26.2: Facebook videos and reels in the website gallery, beside YouTube. Old rows stay YouTube.
ALTER TABLE `GalleryVideo`
    ADD COLUMN `provider` VARCHAR(10) NOT NULL DEFAULT 'youtube',
    MODIFY `youtubeId` VARCHAR(20) NULL,
    ADD COLUMN `fbId` VARCHAR(25) NULL,
    ADD COLUMN `fbUrl` VARCHAR(300) NULL,
    ADD COLUMN `vertical` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `coverUrl` VARCHAR(255) NULL;
