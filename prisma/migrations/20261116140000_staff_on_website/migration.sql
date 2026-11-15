-- Teachers and staff on the school's website: teacher or other staff, shown or not, photo and
-- phone number only when ticked, their order. Staff whose designation reads like office, accounts,
-- library, lab or guard work start as STAFF; everyone else as TEACHER (the school can change it).
ALTER TABLE `Staff` ADD COLUMN `category` ENUM('TEACHER', 'STAFF') NOT NULL DEFAULT 'TEACHER',
    ADD COLUMN `onWebsite` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `sitePhoto` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `sitePhone` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `siteOrder` INTEGER NOT NULL DEFAULT 0;

UPDATE `Staff` SET `category` = 'STAFF'
WHERE LOWER(`designation`) REGEXP 'office|account|librar|lab|guard|peon|cleaner|clerk|driver|night|aya|অফিস|হিসাব|গ্রন্থাগার|লাইব্রেরি|ল্যাব|প্রহরী|দারোয়ান|দপ্তরী|পিয়ন|পরিচ্ছন্ন|আয়া|ঝাড়ু|চালক|কেরানি|করণিক';
