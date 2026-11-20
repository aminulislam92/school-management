-- Irregular candidates on the old curriculum (T8.8): a subject's split for their exams, and
-- exam subjects only they sit.
ALTER TABLE `Subject` ADD COLUMN `oldSplit` JSON NULL;
ALTER TABLE `ExamSubject` ADD COLUMN `irregularOnly` BOOLEAN NOT NULL DEFAULT false;
