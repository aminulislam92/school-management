-- T9.2: the exam routine's times — the exam's usual sitting, and a subject's own when it differs.
ALTER TABLE `Exam` ADD COLUMN `startTime` VARCHAR(5) NULL,
    ADD COLUMN `endTime` VARCHAR(5) NULL;
ALTER TABLE `ExamSubject` ADD COLUMN `startTime` VARCHAR(5) NULL,
    ADD COLUMN `endTime` VARCHAR(5) NULL;
