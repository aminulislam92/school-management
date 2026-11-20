-- T9.1: subjects taught but not always examined. Per class (the default) and per exam: marks
-- needed / optional / none, in the routine and admit card; each exam keeps its own copy of who
-- sits a subject, so later changes to the class's setup never change an exam or its results.
ALTER TABLE `ClassSubject` ADD COLUMN `marksMode` ENUM('REQUIRED', 'OPTIONAL', 'NONE') NOT NULL DEFAULT 'REQUIRED',
    ADD COLUMN `inRoutine` BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE `ExamSubject` ADD COLUMN `sits` JSON NULL,
    ADD COLUMN `marksMode` ENUM('REQUIRED', 'OPTIONAL', 'NONE') NOT NULL DEFAULT 'REQUIRED',
    ADD COLUMN `inRoutine` BOOLEAN NOT NULL DEFAULT true;

-- every exam that already exists keeps what the class's setup says today
UPDATE `ExamSubject` es
SET es.`sits` = (
    SELECT JSON_ARRAYAGG(JSON_OBJECT(
        'type', cs.`type`,
        'groupId', cs.`groupId`,
        'counts', IF(cs.`countsInResult`, CAST('true' AS JSON), CAST('false' AS JSON))
    ))
    FROM `ClassSubject` cs
    WHERE cs.`classId` = es.`classId` AND cs.`subjectId` = es.`subjectId`
)
WHERE es.`irregularOnly` = false;
