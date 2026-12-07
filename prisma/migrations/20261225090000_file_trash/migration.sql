-- AlterTable
ALTER TABLE `StoredFile` ADD COLUMN `deletedById` INTEGER NULL,
    ADD COLUMN `trashedFrom` JSON NULL;

-- CreateIndex
CREATE INDEX `StoredFile_deletedAt_idx` ON `StoredFile`(`deletedAt`);
