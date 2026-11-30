/* ═══ «لست جاهزا الآن؟» — برومبتٌ مجّانيّ وتذكيران قبل الدورة (٣٠ نوفمبر ٢٠٢٦) ═══

   قرارُ صاحب المنصّة (اقتراحُ «١»): «نفّذ ١ و٢». أكثرُ زوّار الإعلان لا يحجزون في أوّل زيارة، ولا يعودون. فمن لم يحجز يكتب
   بريده تحت النموذج فيأخذ «برومبت فحص الوظيفة» — في الصفحة فورا وفي بريده — ثمّ يُذكَّر:
   · **قبل الدورة بأسبوع**، و**قبل يومين** — مرّةً لكلٍّ، بين التاسعة صباحا والتاسعة مساء بتوقيت عمّان كتذكير الحجز.
   · ولا يُذكَّر من طلب قبل أقلّ من يوم (وصله البرومبتُ وفيه رابطُ التسجيل)، ولا من حجز بعدها، ولا من أوقف التذكير.
   · ولا يُذكَّر بالأسبوع من فاته حتى بلغ اليومين: تصله الأخيرةُ وحدَها.

   والبريدُ من Gmail صاحب الدورة كسائر رسائلها، وفي كلّ رسالةٍ رابطُ «أوقف التذكير» بلا دخول، وترويسةُ `List-Unsubscribe`.
   ⚠️ ولا أثرَ في سجلّ الأكاديميّة ولا جداولها: المساحةُ الخاصّة منفصلة (CLAUDE.md). */

import type { PrismaClient } from '@prisma/client'
import { AuthError } from '../auth.service'
import { newStorageKey } from '../storage.service'
import { publicSiteUrl } from '../site-url'
import { AI_JOBS, AI_JOBS_SLUG } from '../../../src/application/private-course/ai-jobs'
import { privateMailReady, sendPrivateMail } from './mailer'
import { cleanSource, ensureCourse } from './registration.service'
import { inSendHours } from './reminders'
import { remindMeHtml, remindMeSubject, remindMeText, type RemindMeKind } from './remind-me-mail'

const HOUR = 3_600_000
const DAY = 24 * HOUR
export const WEEK_BEFORE_MS = 7 * DAY
export const LAST_BEFORE_MS = 2 * DAY
const BATCH = 50

/** أوّلُ شعبة — موعدُ الدورة الذي يُذكَّر به */
function course() {
  const section = [...AI_JOBS.sections].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0]
  return { section, start: Date.parse(section.startsAt) }
}

function urls(token: string) {
  const site = publicSiteUrl()
  return {
    registerUrl: `${site}/ai-jobs?src=remind#register`,
    unsubscribeUrl: `${site}/api/v1/public/private-courses/${AI_JOBS_SLUG}/remind-me/stop/${token}`,
  }
}

async function send(prisma: PrismaClient, kind: RemindMeKind, email: string, token: string) {
  const input = { kind, section: course().section, ...urls(token) }
  return sendPrivateMail(prisma, {
    to: email, subject: remindMeSubject(kind), html: remindMeHtml(input), text: remindMeText(input),
    unsubscribeUrl: input.unsubscribeUrl,
  })
}

/* ── الطلبُ من الصفحة ── */

export async function requestReminder(prisma: PrismaClient, slug: string, input: { email: string; source?: string }) {
  const c = await ensureCourse(prisma, slug)
  if (!c.open) throw new AuthError('closed', 'التسجيل مغلق الآن — راسلنا على واتساب', 409)
  if (Date.now() >= course().start) throw new AuthError('started', 'بدأت الدورة — راسلنا على واتساب', 409)
  const email = input.email.trim().toLowerCase()
  const source = cleanSource(input.source)
  /* طلبٌ ثانٍ بالبريد نفسِه يعيد البرومبت ويعيد التذكيرَ إن أوقفه — ومصدرُه الأوّلُ لا يُمحى */
  const row = await prisma.privateReminderSignup.upsert({
    where: { courseSlug_email: { courseSlug: slug, email } },
    create: { courseSlug: slug, email, source, unsubToken: newStorageKey() },
    update: { unsubscribedAt: null, ...(source ? { source } : {}) },
  })
  const sent = await send(prisma, 'prompt', email, row.unsubToken)
  await prisma.privateReminderSignup.update({
    where: { id: row.id },
    data: sent.ok ? { promptSentAt: new Date(), mailError: null } : { mailError: sent.error },
  })
  /* البرومبتُ يظهر في الصفحة على كلّ حال — فإخفاقُ البريد لا يُسقط الطلب */
  return { ok: true, mailed: sent.ok }
}

/* ── إيقافُ التذكير — من رابط الرسالة، بلا دخول ── */

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,128}$/

export async function stopReminders(prisma: PrismaClient, slug: string, token: string): Promise<boolean> {
  if (!TOKEN_SHAPE.test(token)) return false
  const row = await prisma.privateReminderSignup.findUnique({ where: { unsubToken: token } })
  if (!row || row.courseSlug !== slug) return false
  if (!row.unsubscribedAt) await prisma.privateReminderSignup.update({ where: { id: row.id }, data: { unsubscribedAt: new Date() } })
  return true
}

/** صفحةٌ صغيرةٌ يراها من ضغط «أوقف التذكير» — بلا سكربت ولا ما يُحمَّل من خارجها */
export function stopPageHtml(ok: boolean): string {
  const msg = ok ? 'أوقفنا التذكير. لن تصلك رسائل أخرى عن هذه الدورة.' : 'الرابط غير صحيح.'
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>التذكير</title></head>
<body style="margin:0;font-family:'Segoe UI',Tahoma,Arial,sans-serif;background:#eef5fb;color:#142240;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px;box-sizing:border-box">
<div style="background:#fff;border:2px solid #142240;border-radius:20px;padding:28px 24px;max-width:420px;text-align:center;font-size:18px;line-height:1.8">${msg}</div>
</body></html>`
}

/* ── التذكيران — وظيفةُ العامل كلَّ ساعة ── */

export interface SignupCandidate {
  createdAt: Date
  weekSentAt: Date | null
  lastSentAt: Date | null
  unsubscribedAt: Date | null
}

/** أيُّ تذكيرٍ حان لهذا الطلب — أو لا شيء */
export function dueSignupReminder(s: SignupCandidate, now: Date): 'week' | 'last' | null {
  if (s.unsubscribedAt || s.lastSentAt) return null
  const { start } = course()
  const t = now.getTime()
  if (t >= start) return null
  /* من طلب قبل أقلّ من يوم وصله البرومبتُ وفيه رابطُ التسجيل */
  if (t - s.createdAt.getTime() < DAY) return null
  if (t >= start - LAST_BEFORE_MS) return 'last'
  if (t >= start - WEEK_BEFORE_MS && !s.weekSentAt) return 'week'
  return null
}

export interface SignupReminderResult {
  job: string
  summaryAr: string
  done: number
  failed: number
  ms: number
}

export async function runSignupReminders(prisma: PrismaClient, now = new Date()): Promise<SignupReminderResult> {
  const started = Date.now()
  const out = (summaryAr: string, done = 0, failed = 0): SignupReminderResult =>
    ({ job: 'private_course_signup_reminders', summaryAr, done, failed, ms: Date.now() - started })
  if (!inSendHours(now)) return out('خارج ساعات الإرسال')
  const { start } = course()
  if (now.getTime() < start - WEEK_BEFORE_MS || now.getTime() >= start) return out('ليس موعد تذكير')
  const rows = await prisma.privateReminderSignup.findMany({
    where: { courseSlug: AI_JOBS_SLUG, unsubscribedAt: null, lastSentAt: null, createdAt: { lte: new Date(now.getTime() - DAY) } },
    orderBy: { createdAt: 'asc' },
    take: BATCH * 4,
  })
  const due = rows.map((s) => ({ s, kind: dueSignupReminder(s, now) })).filter((x): x is { s: typeof rows[number]; kind: 'week' | 'last' } => x.kind !== null)
  if (!due.length) return out('لا أحد')
  if (!(await privateMailReady(prisma))) return out(`${due.length} بانتظار ضبط Gmail`)
  /* من حجز بعد طلبه لا يُذكَّر — وحجزُه المرفوضُ ليس حجزا */
  const booked = new Set((await prisma.privateRegistration.findMany({
    where: { courseSlug: AI_JOBS_SLUG, email: { in: due.map((x) => x.s.email) }, status: { not: 'rejected' } },
    select: { email: true },
  })).map((r) => r.email))

  let week = 0
  let last = 0
  let failed = 0
  let tried = 0
  for (const { s, kind } of due) {
    if (booked.has(s.email)) continue
    if (tried >= BATCH) break
    tried += 1
    const sent = await send(prisma, kind, s.email, s.unsubToken)
    const stamp = kind === 'last' ? { lastSentAt: now } : { weekSentAt: now }
    if (sent.ok) {
      await prisma.privateReminderSignup.update({ where: { id: s.id }, data: { ...stamp, mailError: null } })
      if (kind === 'last') last += 1
      else week += 1
      continue
    }
    failed += 1
    /* رفضَ Gmail المستلمَ نفسَه: الإعادةُ لا تغيّر شيئا فيُعدّ مرسلا. وغيرُه (الدخولُ أو الشبكة) يوقف الدورة */
    await prisma.privateReminderSignup.update({ where: { id: s.id }, data: { mailError: sent.error, ...(sent.recipient ? stamp : {}) } })
    if (!sent.recipient) break
  }
  const parts = [week ? `قبل أسبوع ${week}` : '', last ? `قبل يومين ${last}` : '', failed ? `تعذر ${failed}` : ''].filter(Boolean)
  return out(parts.join(' — ') || 'لا أحد', week + last, failed)
}

/* ── في اللوحة ── */

export async function signupsView(prisma: PrismaClient, slug: string) {
  const rows = await prisma.privateReminderSignup.findMany({ where: { courseSlug: slug }, orderBy: { createdAt: 'desc' }, take: 500 })
  const booked = new Set((await prisma.privateRegistration.findMany({
    where: { courseSlug: slug, email: { in: rows.map((r) => r.email) }, status: { not: 'rejected' } },
    select: { email: true },
  })).map((r) => r.email))
  return {
    total: rows.length,
    booked: rows.filter((r) => booked.has(r.email)).length,
    stopped: rows.filter((r) => r.unsubscribedAt).length,
    rows: rows.map((r) => ({
      id: r.id,
      email: r.email,
      source: r.source,
      createdAt: r.createdAt.toISOString(),
      promptSentAt: r.promptSentAt?.toISOString() ?? null,
      weekSentAt: r.weekSentAt?.toISOString() ?? null,
      lastSentAt: r.lastSentAt?.toISOString() ?? null,
      stoppedAt: r.unsubscribedAt?.toISOString() ?? null,
      booked: booked.has(r.email),
      mailError: r.mailError,
    })),
  }
}
