-- «لست جاهزا الآن؟»: من طلب برومبت فحص الوظيفة والتذكيرَ قبل الدورة (٣٠ نوفمبر ٢٠٢٦)
CREATE TABLE "PrivateReminderSignup" (
    "id" UUID NOT NULL,
    "courseSlug" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "source" TEXT,
    "unsubToken" TEXT NOT NULL,
    "promptSentAt" TIMESTAMP(3),
    "weekSentAt" TIMESTAMP(3),
    "lastSentAt" TIMESTAMP(3),
    "mailError" TEXT,
    "unsubscribedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrivateReminderSignup_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PrivateReminderSignup_unsubToken_key" ON "PrivateReminderSignup"("unsubToken");
CREATE UNIQUE INDEX "PrivateReminderSignup_courseSlug_email_key" ON "PrivateReminderSignup"("courseSlug", "email");

ALTER TABLE "PrivateReminderSignup" ADD CONSTRAINT "PrivateReminderSignup_courseSlug_fkey" FOREIGN KEY ("courseSlug") REFERENCES "PrivateCourse"("slug") ON DELETE CASCADE ON UPDATE CASCADE;
