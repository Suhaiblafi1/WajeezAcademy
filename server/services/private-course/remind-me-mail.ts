/* ═══ رسائلُ «لست جاهزا الآن؟» — البرومبتُ فورا، ثمّ تذكيران قبل الدورة (٣٠ نوفمبر ٢٠٢٦) ═══

   قرارُ صاحب المنصّة (اقتراحُ «١»): «نفّذ ١ و٢». ثلاثُ رسائل بقالبٍ واحد:
   · **البرومبت**: نصُّه كاملا وكيف يستعمله، ثمّ سطرٌ عن الدورة وزرُّ التسجيل.
   · **قبل أسبوع** و**قبل يومين**: الموعدُ والسعرُ وما يبنيه فيها، وزرُّ التسجيل — بلا عددِ مقاعد ولا خصم:
     «Delete the counting» (٢٩ نوفمبر ٢٠٢٦) و«yes remove the discount» (٢٣ نوفمبر ٢٠٢٦).
   وفي كلٍّ رابطُ «أوقف التذكير» بلا دخول. ومن Gmail صاحب الدورة، بلا شعار وجيز، بألوان بريد التأكيد (`confirmation-mail.ts`). */

import { AI_JOBS, DISCOUNT_LINE, type PrivateSection } from '../../../src/application/private-course/ai-jobs'
import { JOB_CHECK_PROMPT, JOB_CHECK_PROMPT_STEPS, JOB_CHECK_PROMPT_TITLE } from '../../../src/application/private-course/job-check-prompt'
import { whatsappLink } from '../../../src/application/private-course/phone'
import { button, C, esc, FONT } from './confirmation-mail'
import { PRIVATE_SENDER_NAME } from './mailer'

export type RemindMeKind = 'prompt' | 'week' | 'last'

export interface RemindMeInput {
  kind: RemindMeKind
  section: PrivateSection
  /** صفحةُ الدورة عند نموذجها — `/ai-jobs#register` */
  registerUrl: string
  /** رابطُ إيقاف التذكير باسمه */
  unsubscribeUrl: string
}

export function remindMeSubject(kind: RemindMeKind): string {
  if (kind === 'prompt') return JOB_CHECK_PROMPT_TITLE
  if (kind === 'week') return `باقي أسبوع على الدورة — ${AI_JOBS.dateLabel}`
  return `بعد يومين: ${AI_JOBS.headline}`
}

function when(section: PrivateSection): string {
  return `${AI_JOBS.dateLabel}، ${section.timeLabel} بتوقيت عمّان، مباشر على Zoom`
}

function intro(i: RemindMeInput): string {
  if (i.kind === 'prompt') return 'هذا البرومبت الذي طلبته. يفحص لك أي إعلان وظيفة قبل أن تضيّع وقتك عليه.'
  if (i.kind === 'week') return `باقي أسبوع على الدورة: ${when(i.section)}.`
  return `الدورة بعد يومين: ${when(i.section)}. هذه آخر رسالة تذكير.`
}

const COURSE_LINE = `في الدورة نبني معا مساعدا بـClaude يبحث عن الوظائف، ويفصّل سيرتك لكل وظيفة، ويعبّي الطلبات عنك. ${AI_JOBS.hours} ساعات تطبيق عملي، وأسبوع متابعة على واتساب بعدها.`
/* والخصمُ يُطلب على واتساب — قرارُ صاحب المنصّة (٣ ديسمبر ٢٠٢٦) */
const PRICE_LINE = `الرسوم ${AI_JOBS.priceUsd}$ (${AI_JOBS.priceJod} دينار). ${DISCOUNT_LINE}. والتسجيل حتى نفاد المقاعد.`
const RECORDING_LINE = 'لا تستطيع الحضور؟ احجز، ويصلك تسجيل الدورة على بريدك بعدها.'
const STOP_LINE = 'لا تريد التذكير؟'

export function remindMeHtml(i: RemindMeInput): string {
  const wa = whatsappLink(AI_JOBS.whatsapp)
  const p = (html: string, extra = '') =>
    `<div style="font-family:${FONT};font-size:15px;line-height:1.9;color:${C.ink2}${extra}">${html}</div>`
  const prompt = i.kind === 'prompt'
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;background:${C.ice};border:2px solid ${C.ink};border-radius:16px">
  <tr><td style="padding:16px 18px">
    <div style="font-family:${FONT};font-size:16px;font-weight:800;color:${C.ink}">انسخ البرومبت كما هو</div>
    <div style="font-family:${FONT};font-size:14px;line-height:1.9;color:${C.ink};white-space:pre-wrap;margin-top:8px;background:#ffffff;border:1px solid ${C.line};border-radius:10px;padding:12px 14px">${esc(JOB_CHECK_PROMPT)}</div>
    <div style="font-family:${FONT};font-size:15px;font-weight:700;color:${C.ink};margin-top:14px">كيف تستعمله</div>
    ${JOB_CHECK_PROMPT_STEPS.map((s, n) => p(`${n + 1}. ${esc(s)}`)).join('')}
  </td></tr></table>`
    : ''
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(remindMeSubject(i.kind))}</title></head>
<body style="margin:0;padding:0;background:${C.ice}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(intro(i))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.ice}" dir="rtl">
<tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">

<tr><td style="background:${C.ink};border-radius:20px 20px 0 0;padding:30px 28px 26px;text-align:right">
  <div style="display:inline-block;background:${C.yellow};color:${C.ink};font-family:${FONT};font-size:13px;font-weight:700;padding:6px 14px;border-radius:999px">${esc(i.kind === 'prompt' ? 'هديتك' : AI_JOBS.dateLabel)}</div>
  <div style="font-family:${FONT};font-size:28px;line-height:1.35;font-weight:800;color:#ffffff;margin-top:16px">${esc(i.kind === 'prompt' ? JOB_CHECK_PROMPT_TITLE : AI_JOBS.headline)}</div>
</td></tr>

<tr><td style="background:#ffffff;border-left:2px solid ${C.ink};border-right:2px solid ${C.ink};padding:28px 28px 10px;text-align:right">
  <div style="font-family:${FONT};font-size:18px;font-weight:700;color:${C.ink}">أهلا،</div>
  ${p(esc(intro(i)), ';font-size:16px;margin-top:8px')}
  ${prompt}
  ${p(esc(COURSE_LINE), ';margin-top:18px')}
  ${p(i.kind === 'prompt' ? `${esc(when(i.section))}.<br>${esc(PRICE_LINE)}` : esc(PRICE_LINE), ';margin-top:8px')}
  ${button(i.registerUrl, 'احجز مقعدك', C.yellow, C.ink)}
  ${p(esc(RECORDING_LINE), ';font-size:14px')}
</td></tr>

<tr><td style="background:#ffffff;border:2px solid ${C.ink};border-top:0;border-radius:0 0 20px 20px;padding:18px 28px 26px;text-align:right">
  ${p(`عندك سؤال؟ رد على هذه الرسالة، أو راسلني على واتساب <a href="${esc(wa)}" style="color:${C.blue};font-weight:700;text-decoration:none" dir="ltr">&#x2066;${esc(AI_JOBS.whatsappLabel)}&#x2069;</a>`)}
  <div style="font-family:${FONT};font-size:16px;line-height:1.8;color:${C.ink};margin-top:14px">إلى اللقاء،<br><b>${esc(PRIVATE_SENDER_NAME)}</b></div>
</td></tr>

<tr><td style="padding:16px 10px 0;text-align:center;font-family:${FONT};font-size:12px;line-height:1.7;color:${C.ink2}">${esc(STOP_LINE)} <a href="${esc(i.unsubscribeUrl)}" style="color:${C.ink2}">أوقف التذكير</a><br>دورة تدريبية مستقلة، غير تابعة لشركة Anthropic المطورة لـ Claude.</td></tr>

</table>
</td></tr></table>
</body></html>`
}

export function remindMeText(i: RemindMeInput): string {
  return [
    'أهلا،',
    '',
    intro(i),
    ...(i.kind === 'prompt'
      ? ['', '— انسخ البرومبت كما هو —', '', JOB_CHECK_PROMPT, '', 'كيف تستعمله:', ...JOB_CHECK_PROMPT_STEPS.map((s, n) => `${n + 1}. ${s}`)]
      : []),
    '',
    COURSE_LINE,
    /* التذكيران يقولان الموعدَ في أوّلهما — فلا يُكرَّر */
    ...(i.kind === 'prompt' ? [`${when(i.section)}.`] : []),
    PRICE_LINE,
    `احجز مقعدك: ${i.registerUrl}`,
    RECORDING_LINE,
    '',
    `عندك سؤال؟ رد على هذه الرسالة أو راسلني على واتساب ${AI_JOBS.whatsappLabel}`,
    '',
    'إلى اللقاء،',
    PRIVATE_SENDER_NAME,
    '',
    `${STOP_LINE} ${i.unsubscribeUrl}`,
    'دورة تدريبية مستقلة، غير تابعة لشركة Anthropic المطورة لـ Claude.',
  ].join('\n')
}
