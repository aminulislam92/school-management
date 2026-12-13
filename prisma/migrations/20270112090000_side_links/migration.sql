-- AlterTable
ALTER TABLE `SchoolWebsite` ADD COLUMN `sideLeft` JSON NULL,
    ADD COLUMN `sideLinks` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `sideRight` JSON NULL;
