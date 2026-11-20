-- T10.7: the admission test's rooms and subjects (per class), and a child's marks by subject
ALTER TABLE `AdmissionSeat` ADD COLUMN `examRooms` JSON NULL,
    ADD COLUMN `examSubjects` JSON NULL;

ALTER TABLE `AdmissionApplication` ADD COLUMN `examSubjectMarks` JSON NULL;
