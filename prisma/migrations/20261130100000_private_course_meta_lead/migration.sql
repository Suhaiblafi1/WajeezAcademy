-- أُبلغ Meta بالحجز من الخادم (`Lead`) — مرّةً واحدةً لكلّ حجز (٣٠ نوفمبر ٢٠٢٦)
ALTER TABLE "PrivateRegistration" ADD COLUMN "metaLeadAt" TIMESTAMP(3);
