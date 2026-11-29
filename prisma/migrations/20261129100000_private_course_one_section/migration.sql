-- ═══ الدورة الخاصة: الجمعة ٢٥ ديسمبر، شعبةٌ واحدةٌ صباحيّة (٢٩ نوفمبر ٢٠٢٦) ═══
--
-- قرارا صاحب المنصّة: «change the date to be 25th of Dec» و«شعبة واحدة صباحية فقط».
-- فمن سجّل في المسائيّة يُنقل إلى الصباحيّة — لا شعبةَ غيرُها. ومن تأكّد منهم يرسل له صاحبُ الدورة الموعدَ الجديد من لوحته،
-- ويُعرف بموعد آخر بريدٍ وصله (`mailCourseStart`): فارغُه بريدٌ قبل هذا الحقل، أي بموعد ٥ ديسمبر.

UPDATE "PrivateRegistration" SET "sectionKey" = 'morning' WHERE "courseSlug" = 'ai-jobs' AND "sectionKey" = 'evening';

ALTER TABLE "PrivateRegistration" ADD COLUMN "mailCourseStart" TIMESTAMP(3);
