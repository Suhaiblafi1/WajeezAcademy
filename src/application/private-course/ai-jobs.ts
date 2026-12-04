/* ═══ دورةُ صاحب المنصّة الخاصّة — «اجعل الذكاء الاصطناعي يقدّم على الوظائف عنك» (١٩ نوفمبر ٢٠٢٦) ═══

   قرارُ صاحب المنصّة: «ضع لي خانةً داخل موقع الأكاديميّة كشيءٍ منفصل فقط لأستفيد من السيرفر لشيءٍ شخصيٍّ لي».
   فهذه دورتُه هو لا دورةُ الأكاديميّة: لا تمرّ بالكتالوج ولا بالشعب ولا بالدفع ولا بالأثر، ولا يراها غيرُه في الإدارة.
   صفحتُها `/ai-jobs`، ولوحتُها `/private`، وجدولاها `PrivateCourse` و`PrivateRegistration`.

   وما هنا ثوابتُها: يقرؤها الخادمُ حين يتحقّق من الشعبة ويكتب البريد، وتقرؤها الصفحةُ حين تعرض الموعدَ والسعر — فلا
   يختلف ما يُعلَن عمّا يُقبَل. وما يتغيّر (رابطُ Zoom وملفُّ الدورة وفتحُ التسجيل) في القاعدة يضبطه هو من لوحته. */

/** صاحبُ المساحة الخاصّة — «فقط أنا suhaib@wajeez.co». يقرؤه الخادمُ حارسا (`owner.ts`) والواجهةُ لتُظهر له وحدَه رابطَها */
export const PRIVATE_OWNER_EMAIL = 'suhaib@wajeez.co'

export interface PrivateSection {
  key: 'morning'
  title: string
  /** الوقتُ كما في المنشور — بتوقيت عمّان */
  timeLabel: string
  /** البدايةُ والنهايةُ بالتوقيت العالميّ — عمّان +3 طوال السنة */
  startsAt: string
  endsAt: string
}

export const AI_JOBS_SLUG = 'ai-jobs'

export const AI_JOBS = {
  slug: AI_JOBS_SLUG,
  title: 'دورة التقديم على الوظائف بالذكاء الاصطناعي',
  headline: 'اجعل الذكاء الاصطناعي يقدّم على الوظائف عنك',
  trainer: 'صهيب أحمد الخوالدة',
  /** يومُ الدورة — السبت ٢٦ ديسمبر ٢٠٢٦. كان السبتَ ٥ ديسمبر، ثمّ الجمعةَ ٢٥ ديسمبر («change the date to be 25th of Dec»)،
      ثمّ قرارُ صاحب المنصّة (٢٩ نوفمبر ٢٠٢٦): «الشعبة يجب أن تكون ٢٦ يوم السبت بدلا من الجمعة» */
  dateLabel: 'السبت 26 ديسمبر 2026',
  hours: 4,
  /** السعرُ ١٥٠$ (١٠٦ دنانير) — قرارُ صاحب المنصّة (٣ ديسمبر ٢٠٢٦): «اجعل السعر ١٥٠ دولار.. وامنحهم فرصة التواصل معي
      لمعرفة أحقّيّة الخصومات». فالخصمُ لا يُكتب في الصفحة: يُطلب على واتساب (`DISCOUNT_LINE`) ويُتّفق عليه هناك.
      وكان ٢٠$ (١٤ دينارا)، ومن حجز قبل القرار يبقى على سعره (`PRICE_BEFORE` و`singlePriceAt`). */
  priceUsd: 150,
  priceJod: 106,
  /** شخصان معا (٢١ نوفمبر ٢٠٢٦): «شخصين يكون السعر ٢٠ لأن السعر الأصلي ١٤» — بالدينار، والدولارُ لقياس الإعلان وحدَه.
      أُوقف في الصفحة مع السعر الجديد (٣ ديسمبر ٢٠٢٦، `pairOpen`)، ويبقى سعرُه لمن حجز اثنين قبله */
  pair: { priceJod: 20, priceUsd: 28 },
  /** خانةُ «سجّل مع صديق» في النموذج — مغلقةٌ منذ السعر الجديد */
  pairOpen: false,
  /** الاسمُ المستعار في CliQ — يحوّل إليه المتعلّم */
  cliqAlias: 'suhaiblafi',
  /** واتساب صاحب الدورة كما في المنشور */
  whatsapp: '+962797708080',
  whatsappLabel: '+962 79 770 8080',
  /* شعبةٌ واحدةٌ صباحيّة — قرارُ صاحب المنصّة (٢٩ نوفمبر ٢٠٢٦): «شعبة واحدة صباحية فقط». والمسائيّةُ أُلغيت، ومن سجّل فيها
     نُقل إلى الصباحيّة بترحيل `20261129100000_private_course_one_section` */
  sections: [
    { key: 'morning', title: 'الشعبة الصباحية', timeLabel: '11 صباحا – 3 عصرا', startsAt: '2026-12-26T08:00:00.000Z', endsAt: '2026-12-26T12:00:00.000Z' },
  ] as const satisfies readonly PrivateSection[],
} as const

/* ═══ لا عدّادَ مقاعد (٢٩ نوفمبر ٢٠٢٦) ═══
   كان جدولٌ معلَنٌ ينقص مقعدين كلَّ يومٍ حتى «آخر مقعدين» (١٩ نوفمبر ٢٠٢٦)، فيبقى «آخر مقعدين» أسابيعَ قبل الدورة.
   قرارُ صاحب المنصّة: «Delete the counting» — فلا عددَ في الصفحة ولا في رسائل التذكير، ويبقى «حتى نفاد المقاعد». */

/** عنوانُ الصفحة ووصفُها — في لسان المتصفّح وفي معاينة الرابط (`landing-seo.ts`) */
export const AI_JOBS_SEO = {
  title: `${AI_JOBS.headline} — دورة عملية مباشرة`,
  description:
    `دورة عملية مباشرة على Zoom لأربع ساعات مع ${AI_JOBS.trainer}: تبني فيها مساعدا بـClaude يبحث عن الوظائف ويفصّل سيرتك ويعبّي طلباتك. ${AI_JOBS.dateLabel} — ${AI_JOBS.priceUsd}$ (${AI_JOBS.priceJod} دينار).`,
} as const

export type AiJobsSectionKey = (typeof AI_JOBS.sections)[number]['key']

export const AI_JOBS_SECTION_KEYS = AI_JOBS.sections.map((s) => s.key) as readonly AiJobsSectionKey[]

export function aiJobsSection(key: string): PrivateSection | null {
  return AI_JOBS.sections.find((s) => s.key === key) ?? null
}

/* ═══ من خارج الأردن — واتساب يرتّب الدفع (٢١ نوفمبر ٢٠٢٦) ═══
   قرارُ صاحب المنصّة (اقتراحُ «١»): CliQ داخل الأردن وحدَه، والبطاقةُ أُخفيت كلّيّا. فمن رقمُه خارجَ الأردن لا يجد طريقا
   يدفع به فيترك. فيُقال له في النموذج وخطوة الدفع وبريد التذكير: راسلنا على واتساب ونرتّب الدفع — برسالةٍ جاهزة. */
export const ABROAD_PAY_LINE = 'من خارج الأردن؟ راسلنا على واتساب ونرتب طريقة الدفع'

export function abroadPayMessage(opts: { country?: string; reference?: string } = {}): string {
  const from = opts.country ? `من ${opts.country}` : 'من خارج الأردن'
  const ref = opts.reference ? ` رقم المرجع ${opts.reference}.` : ''
  return `مرحبا، أنا ${from} وأريد التسجيل في دورة التقديم على الوظائف بالذكاء الاصطناعي.${ref} كيف أدفع؟`
}

/* ═══ «سجّل معي» — بعد الحجز (٢١ نوفمبر ٢٠٢٦) ═══
   قرارُه (اقتراحُ «٢»): من يبحث عن عمل يعرف غيرَه يبحث. فرسالةٌ جاهزةٌ على واتساب برابط الصفحة، و`?src=share` يقول
   في اللوحة من جاء منها (`source.ts`). */
export const SHARE_SOURCE = 'share'

export function shareInviteText(origin: string): string {
  return `سجلت في دورة «${AI_JOBS.headline}» — ${AI_JOBS.hours} ساعات مباشرة على Zoom يوم ${AI_JOBS.dateLabel}، بـ${AI_JOBS.priceUsd}$ (${AI_JOBS.priceJod} دينار). إذا تبحث عن عمل سجّل معي: ${origin}/ai-jobs?src=${SHARE_SOURCE}`
}

/** بكسلُ Meta لصفحة الدورة — تقرؤه الصفحةُ (`meta-pixel.ts`) والخادمُ حين يُبلغ بالشراء (`meta-capi.ts`) */
export const META_PIXEL_ID = '1150707094391273'

/** ما يُحوَّل عن الحجز — للاثنين سعرُهما، وللواحد سعرُه */
export function priceJodFor(pair: boolean): number {
  return pair ? AI_JOBS.pair.priceJod : AI_JOBS.priceJod
}

/* ═══ من حجز قبل السعر الجديد يبقى على سعره (٣ ديسمبر ٢٠٢٦) ═══
   السعرُ صار ١٥٠$ يوم ٣ ديسمبر. ومن حجز قبله وُعد بـ٢٠$ (١٤ دينارا) — فلا يطالبه بريدُ التذكير ولا خطوةُ الدفع بـ١٠٦.
   والحدُّ بداية ٣ ديسمبر بتوقيت غرينتش: آخرُ حجزٍ قبل القرار كان في نوفمبر. */
export const PRICE_BEFORE = { until: '2026-12-03T00:00:00.000Z', priceJod: 14, priceUsd: 20 } as const

/** سعرُ الحجز الواحد بحسب وقته — بالدينار لما يُحوَّل، وبالدولار لقياس الإعلان */
export function singlePriceAt(createdAt: Date): { jod: number; usd: number } {
  return createdAt.getTime() < Date.parse(PRICE_BEFORE.until)
    ? { jod: PRICE_BEFORE.priceJod, usd: PRICE_BEFORE.priceUsd }
    : { jod: AI_JOBS.priceJod, usd: AI_JOBS.priceUsd }
}

/* ═══ الخصمُ بالتواصل (٣ ديسمبر ٢٠٢٦) ═══
   «وامنحهم فرصة التواصل معي لمعرفة أحقّيّة الخصومات»: سطرٌ قرب كلّ سعر يفتح واتساب برسالةٍ جاهزة، ويُبلغ Meta بـ`Contact`
   فيبحث الإعلانُ عمّن يراسل. والمبلغُ يُتّفق عليه هناك، ويحوّله صاحبُه ويؤكّده صاحبُ الدورة من لوحته كما هو اليوم. */
export const DISCOUNT_LINE = 'تستحق خصما؟ راسلني على واتساب لتعرف أحقيتك'
export const DISCOUNT_MESSAGE = 'مرحبا، أريد أن أعرف إن كنت أستحق خصما على دورة التقديم على الوظائف بالذكاء الاصطناعي.'

/* ═══ روابطُ ما قبل الدورة — في بريد التأكيد ═══
   قرارُه: «يقول له نزّل Claude Code وأعطه الرابط إن لم يكن مشتركا فيه». فرابطان: التنزيلُ، والاشتراك. */
export const CLAUDE_LINKS = {
  download: 'https://claude.com/download',
  pricing: 'https://claude.com/pricing',
} as const

/** الملفُّ وحدَه: PDF أو صورة، حتى ٨MB — صورةُ الحوالة من الهاتف تكبر */
export const PROOF_MAX_BYTES = 8 * 1024 * 1024
export const PROOF_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf'

/** ملفُّ الدورة المرفقُ بالبريد — حتى ١٥MB، وحدُّ Gmail ٢٥ */
export const COURSE_FILE_MAX_BYTES = 15 * 1024 * 1024
