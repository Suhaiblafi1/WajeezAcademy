/* ═══ دورةُ صاحب المنصّة الخاصّة — من الصفحة إلى بريد التأكيد (١٩ نوفمبر ٢٠٢٦) ═══

   ما يُحرَس هنا، وكلٌّ منه قرارٌ قاله صاحبُ المنصّة:
   ① **التسجيلُ من الصفحة**: الرقمُ بمفتاح الدولة، وصورةُ الحوالة صورةٌ أو PDF بالبايتات، وتسجيلٌ ثانٍ يحدّث الأوّل.
   ② **اللوحةُ له وحدَه**: «فقط أنا suhaib@wajeez.co» — لا مديرَ نظامٍ آخر، ولا بريدُه بلا رتبة.
   ③ **بريدُ التأكيد**: من Gmail صاحبها، فيه رابطُ Zoom شعبته وروابطُ Claude Code وملفُّ الدورة، ودعوةٌ مدعوُّها
      المتعلّمُ وحدَه — و«لا تضع لوقو وجيز.. ولا تُدرج أحدا ثانيا من أكاديميّة وجيز».
   ④ **التحميلُ**: Excel للمسجّلين، كلِّهم أو شعبةٍ وحدَها.
   ⑧ **التذكيرُ**: من حجز ولم يدفع يصله بريدٌ بعد يوم، و«آخر فرصة» بعد ثلاثة — ولا أثرَ في سجلّ الأكاديميّة.
   ⑨ **Stripe**: دفعُ البطاقة يؤكّد الحجزَ ويرسل بريدَ Zoom وحدَه — بتوقيعٍ إلزاميّ، ومرّةً واحدة.
   ⑩ **البطاقةُ مخفيّةٌ كلّيّا**: «أخفِ الدفعَ بالكارد كلّيّا الآن» — ولو بقي رابطُها. وطريقُها في ⑥ و⑨ يُحرس بمفتاحها مفتوحا. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import ExcelJS from 'exceljs'
import { setupTestDb, testPrisma } from '../helpers/db'
import { AuthService } from '../../services/auth.service'
import { buildApp } from '../../http/app'
import {
  PRIVATE_SENDER_EMAIL, setPrivateMailSenderForTests, type GmailConfig, type PrivateMail,
} from '../../services/private-course/mailer'
import { ABROAD_PAY_LINE, AI_JOBS, AI_JOBS_SLUG, CLAUDE_LINKS, DISCOUNT_LINE } from '../../../src/application/private-course/ai-jobs'
import { dueReminder, runPrivateCourseReminders } from '../../services/private-course/reminders'
import { leadEventId, setMetaSenderForTests, settleMetaForTests } from '../../services/private-course/meta-capi'
import { amountJodOf, setCardPaymentsForTests, setPairOpenForTests } from '../../services/private-course/registration.service'
import { createHash, createHmac } from 'node:crypto'
import { runJob } from '../../worker/jobs'
import { dueSignupReminder, runSignupReminders } from '../../services/private-course/remind-me.service'
import { JOB_CHECK_PROMPT, JOB_CHECK_PROMPT_TITLE } from '../../../src/application/private-course/job-check-prompt'

let prisma: PrismaClient
let auth: AuthService
let app: FastifyInstance
let ownerToken = ''
let otherAdminToken = ''
let ownerEmailNoRankToken = ''
const sent: { config: GmailConfig; mail: PrivateMail }[] = []
let ip = 0

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)])
const HTML_AS_PNG = Buffer.from('<html><script>alert(1)</script></html>')

async function session(email: string, roles: string[]): Promise<string> {
  const { userId } = await auth.register(email, 'Owner#12345', 'حساب اختبار')
  for (const roleId of roles) await prisma.userRole.create({ data: { userId, roleId } })
  return (await auth.login(email, 'Owner#12345')).token
}

function register(over: Record<string, unknown> = {}, proof: Buffer = PNG) {
  ip += 1
  return app.inject({
    method: 'POST',
    url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`,
    remoteAddress: `10.77.0.${ip}`,
    payload: {
      fullName: 'سارة أحمد',
      email: `learner-${ip}@test.local`,
      phoneCountry: 'JO',
      phone: '0791234567',
      sectionKey: 'morning',
      proof: { name: 'cliq.png', base64: proof.toString('base64') },
      ...over,
    },
  })
}

const asOwner = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, payload: payload as never, cookies: { wajeez_session: ownerToken } })

beforeAll(async () => {
  await setupTestDb()
  prisma = await testPrisma()
  auth = new AuthService(prisma)
  app = await buildApp(prisma)
  ownerToken = await session('Suhaib@wajeez.co', ['super_admin'])
  otherAdminToken = await session('another-admin@test.local', ['super_admin'])
  setPrivateMailSenderForTests(async (config, mail) => { sent.push({ config, mail }) })
}, 240_000)

afterAll(async () => {
  setPrivateMailSenderForTests(null)
  await app?.close()
})

describe('① التسجيل من الصفحة', () => {
  it('يحفظ الرقم بمفتاح الدولة ويبقى التسجيل قيد المراجعة', async () => {
    const res = await register({ email: 'Sara@Test.local' })
    expect(res.statusCode, res.body).toBe(201)
    const row = await prisma.privateRegistration.findUniqueOrThrow({
      where: { courseSlug_email: { courseSlug: AI_JOBS_SLUG, email: 'sara@test.local' } },
    })
    expect(row.phone).toBe('+962791234567')
    expect(row.status).toBe('pending')
    expect(row.proofMime).toBe('image/png')
  })

  it('يقبل الرقم ملصوقا بمفتاحه وبأرقام هندية', async () => {
    const res = await register({ phoneCountry: 'SA', phone: '+٩٦٦ ٥١٢ ٣٤٥ ٦٧٨' })
    expect(res.statusCode, res.body).toBe(201)
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { phoneCountry: 'SA' } })
    expect(row.phone).toBe('+966512345678')
  })

  it('يرد رقما ناقصا ويقول طوله', async () => {
    const res = await register({ phone: '7912345' })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.message_ar).toContain('9')
  })

  it('يرد صفحة HTML سميت صورة', async () => {
    const res = await register({}, HTML_AS_PNG)
    expect(res.statusCode).toBe(415)
    expect(await prisma.privateRegistration.count({ where: { proofName: 'cliq.png', email: `learner-${ip}@test.local` } })).toBe(0)
  })

  it('يرد حقل الفخ المملوء', async () => {
    const res = await register({ website: 'http://spam.example' })
    expect(res.statusCode).toBe(400)
  })

  it('تسجيل ثان بالبريد نفسه يحدث الأول ولا يضيف صفا', async () => {
    await register({ email: 'twice@test.local', sectionKey: 'morning' })
    const again = await register({ email: 'twice@test.local', fullName: 'سارة أحمد يوسف' })
    expect(again.statusCode, again.body).toBe(201)
    expect(again.json().updated).toBe(true)
    const rows = await prisma.privateRegistration.findMany({ where: { email: 'twice@test.local' } })
    expect(rows).toHaveLength(1)
    expect(rows[0].fullName).toBe('سارة أحمد يوسف')
  })

  it('⚠️ والشعبة المسائية أُلغيت — لا يُحجز فيها (٢٩ نوفمبر ٢٠٢٦: «شعبة واحدة صباحية فقط»)', async () => {
    const res = await register({ email: 'evening@test.local', sectionKey: 'evening' })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('bad_section')
  })

  it('والتسجيل المغلق يرد', async () => {
    await prisma.privateCourse.update({ where: { slug: AI_JOBS_SLUG }, data: { open: false } })
    const res = await register()
    expect(res.statusCode).toBe(409)
    await prisma.privateCourse.update({ where: { slug: AI_JOBS_SLUG }, data: { open: true } })
  })
})

describe('② اللوحة لصاحبها وحده', () => {
  const url = `/api/v1/private/courses/${AI_JOBS_SLUG}`

  it('بلا جلسة: ٤٠١', async () => {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401)
  })

  it('⚠️ مدير نظام آخر لا يراها — ٤٠٤ لا ٤٠٣', async () => {
    const res = await app.inject({ method: 'GET', url, cookies: { wajeez_session: otherAdminToken } })
    expect(res.statusCode).toBe(404)
  })

  it('⚠️ وبريده بلا رتبة مدير النظام لا يكفي', async () => {
    /* حسابٌ ثانٍ بالبريد نفسِه لا يُنشأ — فالرتبةُ تُنزع من حسابه ثمّ تعاد */
    const owner = await prisma.user.findFirstOrThrow({ where: { email: 'suhaib@wajeez.co' } })
    await prisma.userRole.deleteMany({ where: { userId: owner.id, roleId: 'super_admin' } })
    ownerEmailNoRankToken = (await auth.login('suhaib@wajeez.co', 'Owner#12345')).token
    const res = await app.inject({ method: 'GET', url, cookies: { wajeez_session: ownerEmailNoRankToken } })
    expect(res.statusCode).toBe(404)
    await prisma.userRole.create({ data: { userId: owner.id, roleId: 'super_admin' } })
    ownerToken = (await auth.login('suhaib@wajeez.co', 'Owner#12345')).token
  })

  it('وصاحبها يراها ومعها المسجلون', async () => {
    const res = await asOwner('GET', url)
    expect(res.statusCode, res.body).toBe(200)
    const body = res.json()
    expect(body.registrations.length).toBeGreaterThan(0)
    expect(body.course.sections.map((s: { key: string }) => s.key)).toEqual(['morning'])
  })

  it('وصورة الحوالة تفتح له ولا تفتح لغيره', async () => {
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'sara@test.local' } })
    const mine = await asOwner('GET', `/api/v1/private/registrations/${r.id}/proof`)
    expect(mine.statusCode).toBe(200)
    expect(mine.headers['content-type']).toContain('image/png')
    expect(Buffer.from(mine.rawPayload).equals(PNG)).toBe(true)
    const other = await app.inject({ method: 'GET', url: `/api/v1/private/registrations/${r.id}/proof`, cookies: { wajeez_session: otherAdminToken } })
    expect(other.statusCode).toBe(404)
  })
})

describe('③ بريد التأكيد', () => {
  const ZOOM = 'https://us06web.zoom.us/j/81234567890?pwd=abc'

  it('بلا Gmail مضبوط: يتأكد التسجيل ويكتب سبب تعذر البريد', async () => {
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'twice@test.local' } })
    const res = await asOwner('POST', `/api/v1/private/registrations/${r.id}/confirm`, { sendMail: true })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().mail.ok).toBe(false)
    const row = await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })
    expect(row.status).toBe('confirmed')
    expect(row.mailError).toContain('Gmail')
    expect(sent).toHaveLength(0)
  })

  it('كلمة مرور التطبيق تحفظ مختومة ولا تعاد إلا مقنعة', async () => {
    const res = await asOwner('PUT', '/api/v1/private/mail', { appPassword: 'abcd efgh ijkl mnop' })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toMatchObject({ ready: true, user: PRIVATE_SENDER_EMAIL, passwordTail: '••••mnop' })
    expect(res.body).not.toContain('abcdefghijklmnop')
    const row = await prisma.integrationSetting.findUniqueOrThrow({ where: { provider: 'private_gmail' } })
    expect(JSON.stringify(row.config)).not.toContain('abcdefghijklmnop')
  })

  it('يرفض رابطا ليس من Zoom', async () => {
    const res = await asOwner('PATCH', `/api/v1/private/courses/${AI_JOBS_SLUG}`, { zoom: { morning: { url: 'https://evil.example/j/1' } } })
    expect(res.statusCode).toBe(400)
  })

  it('⚠️ التأكيد يرسل من Gmail صاحبها: رابط Zoom شعبته وروابط Claude Code وملف الدورة — وبلا وجيز', async () => {
    await asOwner('PATCH', `/api/v1/private/courses/${AI_JOBS_SLUG}`, { zoom: { morning: { url: ZOOM, passcode: '445566' } } })
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'sara@test.local' } })
    const res = await asOwner('POST', `/api/v1/private/registrations/${r.id}/confirm`, { sendMail: true })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().mail).toEqual({ ok: true })

    const { config, mail } = sent.at(-1)!
    expect(config.user).toBe(PRIVATE_SENDER_EMAIL)
    expect(config.appPassword).toBe('abcdefghijklmnop')
    expect(mail.to).toBe('sara@test.local')
    expect(mail.html).toContain(ZOOM.replace(/&/g, '&amp;'))
    expect(mail.html).toContain('445566')
    expect(mail.html).toContain(CLAUDE_LINKS.download)
    expect(mail.html).toContain(CLAUDE_LINKS.pricing)
    expect(mail.text).toContain(ZOOM)
    expect(mail.html).toContain('الشعبة الصباحية')
    expect(mail.html).toContain('السبت 26 ديسمبر 2026')

    /* ملفُّ الدورة مرفقٌ — المنشورُ المضمَّن ما لم يُرفع غيرُه */
    expect(mail.attachments?.map((a) => a.contentType)).toEqual(['application/pdf'])
    expect(mail.attachments![0].content.subarray(0, 5).toString('ascii')).toBe('%PDF-')

    /* والدعوةُ: المدعوُّ المتعلّمُ وحدَه، والمنظِّمُ بريدُ صاحب الدورة */
    const ics = mail.ics!
    const attendees = ics.replace(/\r\n /g, '').split('\r\n').filter((l) => l.startsWith('ATTENDEE'))
    expect(attendees).toHaveLength(1)
    expect(attendees[0]).toContain('mailto:sara@test.local')
    expect(ics).toContain(`mailto:${PRIVATE_SENDER_EMAIL}`)
    expect(ics).toContain('DTSTART:20261226T080000Z')

    /* ولا اسمَ للأكاديميّة في شيءٍ منها */
    const everything = [mail.subject, mail.html, mail.text, ics, ...(mail.attachments ?? []).map((a) => a.filename)].join('\n')
    expect(everything).not.toMatch(/wajeez/i)
    expect(everything).not.toContain('وجيز')

    const row = await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })
    expect(row.mailSentAt).not.toBeNull()
    expect(row.mailZoomUrl).toBe(ZOOM)
  })

  it('تغيير رابط Zoom يظهر من لم يصله الرابط الجديد — والإرسال من جديد يصلحه', async () => {
    const NEW = 'https://us06web.zoom.us/j/89999999999'
    await asOwner('PATCH', `/api/v1/private/courses/${AI_JOBS_SLUG}`, { zoom: { morning: { url: NEW } } })
    const before = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json()
    const sara = before.registrations.find((x: { email: string }) => x.email === 'sara@test.local')
    expect(sara.zoomMissing).toBe(true)
    const res = await asOwner('POST', `/api/v1/private/registrations/${sara.id}/send`)
    expect(res.json().registration.zoomMissing).toBe(false)
    expect(sent.at(-1)!.mail.html).toContain(NEW)
  })

  it('ورفع ملف آخر للدورة يرفق بدل الأصلي', async () => {
    const pdf = Buffer.from('%PDF-1.4\n% test file\n')
    const up = await app.inject({
      method: 'PUT', url: `/api/v1/private/courses/${AI_JOBS_SLUG}/file?name=${encodeURIComponent('دليل الدورة.pdf')}`,
      payload: pdf, headers: { 'content-type': 'application/octet-stream' }, cookies: { wajeez_session: ownerToken },
    })
    expect(up.statusCode, up.body).toBe(200)
    expect(up.json().course.file).toEqual({ name: 'دليل الدورة.pdf', custom: true })
    const sara = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'sara@test.local' } })
    await asOwner('POST', `/api/v1/private/registrations/${sara.id}/send`)
    const att = sent.at(-1)!.mail.attachments![0]
    expect(att.filename).toBe('دليل الدورة.pdf')
    expect(att.content.equals(pdf)).toBe(true)
  })

  it('والرفض لا يرسل شيئا', async () => {
    const res = await register({ email: 'reject-me@test.local' })
    expect(res.statusCode).toBe(201)
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'reject-me@test.local' } })
    const before = sent.length
    const out = await asOwner('POST', `/api/v1/private/registrations/${r.id}/reject`)
    expect(out.json().registration.status).toBe('rejected')
    expect(sent.length).toBe(before)
  })
})

describe('④ التحميل', () => {
  it('Excel فيه ورقة للكل وورقة لكل شعبة', async () => {
    const res = await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}/export.xlsx`)
    expect(res.statusCode).toBe(200)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as never)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['الكل', 'الشعبة الصباحية'])
    const all = wb.getWorksheet('الكل')!
    const names = all.getColumn(2).values.filter(Boolean)
    expect(names).toContain('sara@test.local')
  })

  it('وشعبة وحدها بمؤكديها', async () => {
    const res = await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}/export.xlsx?section=morning&status=confirmed`)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as never)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['الشعبة الصباحية'])
    const emails = wb.worksheets[0].getColumn(2).values.filter((v) => typeof v === 'string' && v.includes('@'))
    expect(emails.sort()).toEqual(['sara@test.local', 'twice@test.local'])
  })

  it('ولا يحمله غيره', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/v1/private/courses/${AI_JOBS_SLUG}/export.xlsx`, cookies: { wajeez_session: otherAdminToken } })
    expect(res.statusCode).toBe(404)
  })
})

/* ═══ ⑤ احجز أوّلا وادفع بعد — ومن أين جاء (٢٠ نوفمبر ٢٠٢٦) ═══
   قرارُ صاحب المنصّة «ابدأ بالأوّل»: الحجزُ بلا صورة حوالة، ورابطُ دفعٍ باسمه يرفع منه متى حوّل،
   ولوحتُه ترى «بانتظار الدفع» ومصدرَ كلّ حجز. */
describe('⑤ الحجز أولا والدفع بعد', () => {
  const reserve = (email: string, over: Record<string, unknown> = {}) => {
    ip += 1
    return app.inject({
      method: 'POST',
      url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`,
      remoteAddress: `10.78.0.${ip}`,
      payload: { fullName: 'ليلى حسن', email, phoneCountry: 'AE', phone: '0501234567', sectionKey: 'morning', ...over },
    })
  }
  const payUrl = (token: string) => `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${token}`

  it('⚠️ يحجز بلا صورة حوالة ويعيد رابط دفعه — ويحفظ مصدره', async () => {
    const res = await reserve('layla@test.local', { source: 'Instagram · story · bf1' })
    expect(res.statusCode, res.body).toBe(201)
    const body = res.json()
    expect(body.hasProof).toBe(false)
    expect(body.payToken).toMatch(/^[A-Za-z0-9_-]{16,}$/)
    const row = await prisma.privateRegistration.findUniqueOrThrow({ where: { payToken: body.payToken } })
    expect(row.proofKey).toBeNull()
    expect(row.status).toBe('pending')
    expect(row.source).toBe('Instagram · story · bf1')
  })

  it('ورابط الدفع يقول الاسم الأول والشعبة — لا البريد ولا الرقم', async () => {
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'layla@test.local' } })
    const res = await app.inject({ method: 'GET', url: payUrl(row.payToken) })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ firstName: 'ليلى', sectionTitle: 'الشعبة الصباحية', status: 'pending', hasProof: false })
    expect(res.body).not.toContain('layla@test.local')
    expect(res.body).not.toContain('501234567')
  })

  it('⚠️ ورابط لا وجود له ٤٠٤', async () => {
    expect((await app.inject({ method: 'GET', url: payUrl('x'.repeat(32)) })).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: payUrl('../../etc') })).statusCode).toBe(404)
  })

  it('⚠️ والرفع من الرابط يحفظ الصورة — وHTML المسمى صورة يرد', async () => {
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'layla@test.local' } })
    const bad = await app.inject({ method: 'POST', url: payUrl(row.payToken), payload: { proof: { name: 'x.png', base64: HTML_AS_PNG.toString('base64') } } })
    expect(bad.statusCode).toBe(415)
    const ok = await app.inject({
      method: 'POST', url: payUrl(row.payToken),
      payload: { proof: { name: 'cliq.png', base64: PNG.toString('base64') }, note: 'باسم أخي' },
    })
    expect(ok.statusCode, ok.body).toBe(200)
    expect(ok.json()).toMatchObject({ hasProof: true, status: 'pending' })
    const after = await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })
    expect(after.proofMime).toBe('image/png')
    expect(after.proofUploadedAt).not.toBeNull()
    expect(after.note).toBe('باسم أخي')
  })

  it('وحجز ثان بالبريد نفسه يبقي رابطه وحوالته ومصدره الأول', async () => {
    const before = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'layla@test.local' } })
    const res = await reserve('layla@test.local', { sectionKey: 'morning' })
    expect(res.json().payToken).toBe(before.payToken)
    const after = await prisma.privateRegistration.findUniqueOrThrow({ where: { id: before.id } })
    expect(after.proofKey).toBe(before.proofKey)
    expect(after.source).toBe('Instagram · story · bf1')
    expect(after.sectionKey).toBe('morning')
  })

  it('واللوحة ترى من لم يدفع ورابطه ومصدره، وExcel فيه الحوالة والمصدر', async () => {
    await reserve('nopay@test.local')
    const o = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json()
    const nopay = o.registrations.find((x: { email: string }) => x.email === 'nopay@test.local')
    expect(nopay.proof).toBeNull()
    expect(nopay.payToken).toBeTruthy()
    expect(nopay.source).toBeNull()
    const x = await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}/export.xlsx`)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(x.rawPayload as never)
    const all = wb.getWorksheet('الكل')!
    const header = (all.getRow(1).values as unknown[]).filter(Boolean)
    expect(header).toContain('المصدر')
    const col = (name: string) => (all.getRow(1).values as unknown[]).indexOf(name)
    const rowOf = (email: string) => all.getRows(2, all.rowCount - 1)!.find((r) => r.getCell(2).value === email)!
    expect(rowOf('nopay@test.local').getCell(col('الحوالة')).value).toBe('لم يرفعها بعد')
    expect(rowOf('nopay@test.local').getCell(col('المصدر')).value).toBe('مباشر')
    expect(rowOf('layla@test.local').getCell(col('المصدر')).value).toBe('Instagram · story · bf1')
  })

  it('ومن تأكد لا يرفع من الرابط', async () => {
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'sara@test.local' } })
    const res = await app.inject({ method: 'POST', url: payUrl(row.payToken), payload: { proof: { name: 'p.png', base64: PNG.toString('base64') } } })
    expect(res.statusCode).toBe(409)
  })
})

/* ═══ ⑥ الدفع بالبطاقة لمن هو خارج الأردن (٢١ نوفمبر ٢٠٢٦) ═══
   CliQ لا يعمل إلّا داخل الأردن. فصاحبُ الدورة يلصق رابطَ صفحة دفعٍ من مزوّده، فيظهر للحاجز خيارُ «بطاقة» —
   ولمن رقمُه خارجَ الأردن أوّلا. ولا إيصالَ يُرفع لها: «لو دفع يصل له التأكيد مباشرة، لا حاجة ليثبته» — فيُكتب
   أنّه ذهب إليها، ويطابقه صاحبُ الدورة في Stripe برقم مرجعه. والصورةُ المرفوعةُ حوالةُ CliQ دائما. */
describe('⑥ الدفع بالبطاقة', () => {
  /* البطاقةُ مخفيّةٌ كلّيّا (⑩) — وطريقُها يُحرس هنا بمفتاحها مفتوحا، كي يعود كما كان إن أُعيد */
  beforeAll(() => setCardPaymentsForTests(true))
  afterAll(() => setCardPaymentsForTests(null))
  const STRIPE = 'https://buy.stripe.com/test_abc123'
  const payUrl = (token: string) => `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${token}`

  it('بلا رابط: لا خيار بطاقة في الصفحة ولا في رابط الدفع', async () => {
    const state = (await app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}` })).json()
    expect(state.card).toBe(false)
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'nopay@test.local' } })
    expect((await app.inject({ method: 'GET', url: payUrl(row.payToken) })).json().cardUrl).toBeNull()
  })

  it('⚠️ يرد رابطا ليس https', async () => {
    const res = await asOwner('PATCH', `/api/v1/private/courses/${AI_JOBS_SLUG}`, { cardUrl: 'http://paypal.me/someone' })
    expect(res.statusCode).toBe(400)
  })

  it('⚠️ برابط Stripe: يظهر الخيار، ويحمل رقم مرجع الحاجز، ومن رقمه خارج الأردن يقال له', async () => {
    const res = await asOwner('PATCH', `/api/v1/private/courses/${AI_JOBS_SLUG}`, { cardUrl: STRIPE })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().course.cardUrl).toBe(STRIPE)
    expect((await app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}` })).json().card).toBe(true)

    const uae = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'nopay@test.local' } })
    const info = (await app.inject({ method: 'GET', url: payUrl(uae.payToken) })).json()
    expect(info.abroad).toBe(true)
    const link = new URL(info.cardUrl)
    expect(link.origin + link.pathname).toBe(STRIPE)
    expect(link.searchParams.get('client_reference_id')).toBe(uae.id.slice(0, 8).toUpperCase())
    expect(info.cardUrl).not.toContain('nopay@test.local')

    const jo = await prisma.privateRegistration.findFirstOrThrow({ where: { phoneCountry: 'JO' } })
    expect((await app.inject({ method: 'GET', url: payUrl(jo.payToken) })).json().abroad).toBe(false)
  })

  it('⚠️ ضغط «ادفع بالبطاقة» يكتب أنه اختارها بلا إيصال — في رابطه واللوحة وExcel', async () => {
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'nopay@test.local' } })
    const res = await app.inject({ method: 'POST', url: `${payUrl(row.payToken)}/card` })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toMatchObject({ cardChosen: true, hasProof: false, status: 'pending' })
    expect((await app.inject({ method: 'GET', url: payUrl(row.payToken) })).json().cardChosen).toBe(true)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })).payMethod).toBe('card')
    const o = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json()
    const mine = o.registrations.find((x: { email: string }) => x.email === 'nopay@test.local')
    expect(mine.payMethod).toBe('card')
    expect(mine.proof).toBeNull()
    const x = await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}/export.xlsx`)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(x.rawPayload as never)
    const all = wb.getWorksheet('الكل')!
    const col = (all.getRow(1).values as unknown[]).indexOf('طريقة الدفع')
    const cell = all.getRows(2, all.rowCount - 1)!.find((r) => r.getCell(2).value === 'nopay@test.local')!.getCell(col).value
    expect(cell).toBe('بطاقة')
  })

  it('⚠️ والصورة المرفوعة حوالة CliQ دائما — ولو قال الطلب «بطاقة»، وضغط البطاقة بعدها لا يغيرها', async () => {
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'nopay@test.local' } })
    const up = await app.inject({
      method: 'POST', url: payUrl(row.payToken),
      payload: { proof: { name: 'receipt.png', base64: PNG.toString('base64') }, payMethod: 'card' },
    })
    expect(up.statusCode, up.body).toBe(200)
    expect(up.json()).toMatchObject({ hasProof: true, cardChosen: false })
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })).payMethod).toBe('cliq')
    const again = await app.inject({ method: 'POST', url: `${payUrl(row.payToken)}/card` })
    expect(again.statusCode, again.body).toBe(200)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })).payMethod).toBe('cliq')
  })

  it('والإفراغ يخفي الخيار — وضغط البطاقة بعده لا يكتب شيئا', async () => {
    await asOwner('PATCH', `/api/v1/private/courses/${AI_JOBS_SLUG}`, { cardUrl: '' })
    expect((await app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}` })).json().card).toBe(false)
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'layla@test.local' } })
    const res = await app.inject({ method: 'POST', url: `${payUrl(row.payToken)}/card` })
    expect(res.statusCode, res.body).toBe(200)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })).payMethod).toBe(row.payMethod)
  })
})

/* ═══ ⑦ النموذج مع صورة الحوالة — «اعمل فورم التسجيل مع رفع صورة الحوالة» (٢١ نوفمبر ٢٠٢٦) ═══ */
describe('⑦ التسجيل وصورة الحوالة معا', () => {
  it('⚠️ يحفظ الصورة مع التسجيل حوالة CliQ — ولا يحتاج خطوة ثانية', async () => {
    ip += 1
    const res = await app.inject({
      method: 'POST', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`, remoteAddress: `10.79.0.${ip}`,
      payload: {
        fullName: 'رنا عادل', email: 'rana@test.local', phoneCountry: 'QA', phone: '33123456', sectionKey: 'morning',
        proof: { name: 'receipt.png', base64: PNG.toString('base64') }, payMethod: 'card',
      },
    })
    expect(res.statusCode, res.body).toBe(201)
    expect(res.json().hasProof).toBe(true)
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'rana@test.local' } })
    /* البطاقةُ لا إيصالَ لها — فما رُفع حوالةٌ ولو قال الطلبُ «بطاقة» */
    expect(row.payMethod).toBe('cliq')
    expect(row.proofUploadedAt).not.toBeNull()
  })

  it('وبلا طريقة مذكورة فهي CliQ', async () => {
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'sara@test.local' } })
    expect(row.payMethod).toBe('cliq')
  })
})

/* ═══ ⑧ تذكيرُ من حجز ولم يدفع (٢١ نوفمبر ٢٠٢٦) ═══
   «if they haven't paid, remind them next day as reminder, after three days last chance». والأوقاتُ كلُّها ثابتةٌ
   قبل الدورة (٥ ديسمبر) لا من ساعة الجهاز — فلا يسقط الحارسُ يومَ يمرّ تاريخها. */
describe('⑧ تذكير من لم يدفع', () => {
  const DAY = 86_400_000
  const HOUR = 3_600_000
  /* ظهرُ عمّان (09:00Z) قبل الدورة بعشرة أيام */
  const NOON = new Date('2026-11-25T09:00:00.000Z')
  const at = (ms: number) => new Date(NOON.getTime() + ms)
  let n = 0

  async function reserved(createdAt: Date, data: Record<string, unknown> = {}) {
    n += 1
    return prisma.privateRegistration.create({
      data: {
        courseSlug: AI_JOBS_SLUG, sectionKey: 'morning', fullName: 'هند سالم', email: `remind-${n}@test.local`,
        phone: '+971501234567', phoneCountry: 'AE', payToken: `remind${n}`.padEnd(24, 'x'), createdAt, ...data,
      },
    })
  }
  const mailsTo = (email: string) => sent.filter((x) => x.mail.to === email).map((x) => x.mail)
  const row = (id: string) => prisma.privateRegistration.findUniqueOrThrow({ where: { id } })

  it('⚠️ بعد يوم: تذكير واحد برابط دفعه وCliQ — بلا وجيز، ولا يتكرر', async () => {
    const r = await reserved(at(-1.5 * DAY))
    const early = await reserved(at(-20 * HOUR))
    await runPrivateCourseReminders(prisma, NOON)
    const [mail, ...more] = mailsTo(r.email)
    expect(more).toHaveLength(0)
    expect(mail.subject).toBe('مقعدك محجوز — أكمل الدفع لتأكيده')
    expect(mail.html).toContain(`/ai-jobs/pay/${r.payToken}`)
    expect(mail.text).toContain(`/ai-jobs/pay/${r.payToken}`)
    expect(mail.text).toContain(AI_JOBS.cliqAlias)
    expect(mail.html, 'اسم الأكاديمية في بريد خاص').not.toMatch(/وجيز|wajeez/i)
    expect(mail.html, 'وعد بإلغاء لا نفعله').not.toMatch(/نلغي|سيلغى/)
    expect(mail.html).not.toContain('دفعت بالبطاقة؟')
    expect((await row(r.id)).remindedAt).toEqual(NOON)
    expect(mailsTo(early.email), 'ذكر قبل يوم').toHaveLength(0)

    await runPrivateCourseReminders(prisma, at(HOUR))
    expect(mailsTo(r.email), 'تكرر التذكير').toHaveLength(1)
  })

  it('⚠️ بعد ثلاثة أيام: «آخر فرصة» بلا عدد مقاعد — وبعد يوم من التذكير على الأقل', async () => {
    const r = await reserved(at(-2.5 * DAY), { remindedAt: at(-1.4 * DAY) })
    const justReminded = await reserved(at(DAY - 3.2 * DAY), { remindedAt: at(DAY - 2 * HOUR) })
    await runPrivateCourseReminders(prisma, at(DAY))
    const [mail, ...more] = mailsTo(r.email)
    expect(more).toHaveLength(0)
    expect(mail.subject).toBe('آخر فرصة لتأكيد مقعدك')
    /* «Delete the counting» (٢٩ نوفمبر ٢٠٢٦): المقاعد محدودة بلا عدد — في الرسالة ونصها */
    expect(mail.html).toContain('المقاعد محدودة')
    for (const body of [mail.html, mail.text ?? '']) expect(body).not.toMatch(/متوفر\s*\d|آخر مقعدين|\d+\s*مقاعد/)
    expect(mail.html).toContain(`/ai-jobs/pay/${r.payToken}`)
    expect((await row(r.id)).lastChanceAt).toEqual(at(DAY))
    expect(mailsTo(justReminded.email), 'آخر فرصة بعد التذكير بساعتين').toHaveLength(0)
    expect((await row(justReminded.id)).lastChanceAt).toBeNull()
  })

  it('⚠️ ومن فاته اليوم الأول حتى بلغ الثالث تصله «آخر فرصة» وحدها', async () => {
    const r = await reserved(at(-4 * DAY))
    await runPrivateCourseReminders(prisma, NOON)
    expect(mailsTo(r.email).map((m) => m.subject)).toEqual(['آخر فرصة لتأكيد مقعدك'])
    expect((await row(r.id)).remindedAt).toBeNull()
  })

  it('⚠️ لا تذكير لمن رفع الحوالة أو تأكد أو رفض — ولا ليلا ولا بعد بدء شعبته', async () => {
    const quiet = await Promise.all([
      reserved(at(-1.5 * DAY), { proofKey: 'private/x.png' }),
      reserved(at(-1.5 * DAY), { status: 'confirmed' }),
      reserved(at(-1.5 * DAY), { status: 'rejected' }),
    ])
    await runPrivateCourseReminders(prisma, NOON)
    for (const q of quiet) expect(mailsTo(q.email), q.email).toHaveLength(0)

    const night = await reserved(at(-1.5 * DAY + 12 * HOUR))
    const out = await runPrivateCourseReminders(prisma, at(12 * HOUR))
    expect(out.summaryAr).toBe('خارج ساعات الإرسال')
    expect(mailsTo(night.email)).toHaveLength(0)

    const late = await reserved(new Date('2026-12-24T09:00:00.000Z'))
    await runPrivateCourseReminders(prisma, new Date('2026-12-26T09:00:00.000Z'))
    expect(mailsTo(late.email), 'تذكير بعد بدء الشعبة').toHaveLength(0)
  })

  it('⚠️ ومن ضغط «ادفع بالبطاقة» يقال له لا يفعل شيئا إن دفع — حين تكون البطاقة معروضة', async () => {
    setCardPaymentsForTests(true)
    await prisma.privateCourse.update({ where: { slug: AI_JOBS_SLUG }, data: { cardUrl: 'https://buy.stripe.com/test_abc123' } })
    try {
      const r = await reserved(at(-1.2 * DAY), { payMethod: 'card' })
      await runPrivateCourseReminders(prisma, NOON)
      const [mail] = mailsTo(r.email)
      expect(mail.html).toContain('دفعت بالبطاقة؟ لا تحتاج لفعل شيء')
      expect(mail.text).toContain('دفعت بالبطاقة؟ لا تحتاج لفعل شيء')
      expect(mail.text).toContain('بالبطاقة من الرابط نفسه')
    } finally {
      setCardPaymentsForTests(null)
      await prisma.privateCourse.update({ where: { slug: AI_JOBS_SLUG }, data: { cardUrl: null } })
    }
  })

  it('⚠️ بلا Gmail لا محاولة ولا خطأ يكتب — ثم يلحق حين يضبط', async () => {
    const r = await reserved(at(-1.1 * DAY))
    await asOwner('PUT', '/api/v1/private/mail', { appPassword: '' })
    const out = await runPrivateCourseReminders(prisma, NOON)
    expect(out.summaryAr).toMatch(/بانتظار ضبط Gmail/)
    expect(mailsTo(r.email)).toHaveLength(0)
    expect((await row(r.id)).reminderError).toBeNull()
    await asOwner('PUT', '/api/v1/private/mail', { appPassword: 'abcd efgh ijkl mnop' })
    await runPrivateCourseReminders(prisma, at(HOUR))
    expect(mailsTo(r.email)).toHaveLength(1)
  })

  it('⚠️ إخفاق Gmail يكتب الخطأ ويوقف الدورة ويعاد بعدها — ورفض المستلم لا يعاد', async () => {
    const a = await reserved(at(-10 * DAY))
    const b = await reserved(at(-9 * DAY))
    let calls = 0
    setPrivateMailSenderForTests(async () => { calls += 1; throw Object.assign(new Error('auth'), { code: 'EAUTH' }) })
    const out = await runPrivateCourseReminders(prisma, NOON)
    expect(calls, 'استمر يحاول بعد رفض الدخول').toBe(1)
    expect(out.failed).toBe(1)
    expect(await row(a.id)).toMatchObject({ reminderError: 'رفض Gmail الدخول — تأكد من البريد وكلمة مرور التطبيق', lastChanceAt: null })

    setPrivateMailSenderForTests(async (config, mail) => {
      if (mail.to === b.email) throw Object.assign(new Error('no such user'), { responseCode: 550 })
      sent.push({ config, mail })
    })
    await runPrivateCourseReminders(prisma, at(HOUR))
    expect(await row(a.id)).toMatchObject({ reminderError: null, lastChanceAt: at(HOUR) })
    expect(mailsTo(a.email)).toHaveLength(1)
    expect(await row(b.id), 'رفض المستلم يعاد كل ساعة').toMatchObject({ reminderError: 'رفض Gmail عنوان المستلم', lastChanceAt: at(HOUR) })
    setPrivateMailSenderForTests(async (config, mail) => { sent.push({ config, mail }) })
  })

  it('⚠️ وظيفة في العامل — ولا أثر في سجل الأكاديمية', async () => {
    const r = await reserved(at(-1.3 * DAY))
    const out = await runJob(prisma, 'private_course_reminders', at(2 * HOUR))
    expect(out.done).toBeGreaterThanOrEqual(1)
    expect(mailsTo(r.email)).toHaveLength(1)
    expect(await prisma.auditEvent.count({ where: { action: 'worker.private_course_reminders' } }), 'أثر في سجل الأكاديمية').toBe(0)
  })

  it('واللوحة تقول ما وصله', async () => {
    const o = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json()
    const first = o.registrations.find((x: { email: string }) => x.email === 'remind-1@test.local')
    expect(first.remindedAt).toBe(NOON.toISOString())
    expect(first.lastChanceAt).toBeNull()
  })
})

/* ═══ ⑨ Stripe يؤكد دفع البطاقة وحده (٢١ نوفمبر ٢٠٢٦) ═══
   «نعم اربط Stripe ليتأكّد تلقائيّا». والخبرُ موقَّعٌ بصيغة Stripe، والمطابقةُ برقم المرجع في رابط البطاقة ثمّ بالبريد. */
describe('⑨ Stripe يؤكد دفع البطاقة', () => {
  beforeAll(() => setCardPaymentsForTests(true))
  afterAll(() => setCardPaymentsForTests(null))
  const SECRET = 'whsec_testSecretForPrivateCourse123'
  const HOOK = `/api/v1/public/private-courses/${AI_JOBS_SLUG}/stripe-webhook`
  let k = 0
  const sign = (body: string, secret = SECRET, t = Math.floor(Date.now() / 1000)) =>
    `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`
  const event = (session: Record<string, unknown>, type = 'checkout.session.completed') => JSON.stringify({
    id: `evt_${++k}`, type,
    data: { object: { object: 'checkout.session', id: `cs_test_${k}`, payment_status: 'paid', amount_total: AI_JOBS.priceUsd * 100, currency: 'usd', payment_intent: `pi_test_${k}`, ...session } },
  })
  const post = (body: string, signature = sign(body)) => app.inject({
    method: 'POST', url: HOOK, payload: body, headers: { 'content-type': 'application/json', 'stripe-signature': signature },
  })
  const pending = (email: string, data: Record<string, unknown> = {}) => prisma.privateRegistration.create({
    data: {
      courseSlug: AI_JOBS_SLUG, sectionKey: 'morning', fullName: 'مازن خليل', email, phone: '+966501234567', phoneCountry: 'SA',
      payToken: `stripe-${email}`.replace(/[^A-Za-z0-9_-]/g, '-').padEnd(24, 'x'), ...data,
    },
  })
  const ref = (id: string) => id.slice(0, 8).toUpperCase()

  it('⚠️ بلا مفتاح يرد 503 فيعيده Stripe — ولا يتأكد شيء', async () => {
    const r = await pending('stripe-early@test.local')
    const body = event({ client_reference_id: ref(r.id) })
    expect((await post(body)).statusCode).toBe(503)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('pending')
  })

  it('⚠️ المفتاح له وحده، ويحفظ مختوما ولا يعاد إلا مقنعا — ويرد ما ليس whsec_', async () => {
    const other = await app.inject({ method: 'PUT', url: '/api/v1/private/stripe', payload: { webhookSecret: SECRET }, cookies: { wajeez_session: otherAdminToken } })
    expect(other.statusCode).toBe(404)
    expect((await asOwner('PUT', '/api/v1/private/stripe', { webhookSecret: 'sk_live_nope' })).statusCode).toBe(400)
    const res = await asOwner('PUT', '/api/v1/private/stripe', { webhookSecret: SECRET })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toMatchObject({ ready: true, source: 'db', secretTail: '••••e123' })
    expect(res.body).not.toContain(SECRET)
    const row = await prisma.integrationSetting.findUniqueOrThrow({ where: { provider: 'private_stripe' } })
    expect(JSON.stringify(row.config), 'المفتاح مكتوب بنصه في القاعدة').not.toContain('testSecretForPrivateCourse')
    expect((await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json().stripe.ready).toBe(true)
  })

  it('⚠️ توقيع خاطئ أو قديم أو بغير صيغة Stripe يرد بـ400 — ولا يتأكد أحد', async () => {
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'stripe-early@test.local' } })
    const body = event({ client_reference_id: ref(r.id) })
    expect((await post(body, sign(body, 'whsec_someoneElsesSecret0000'))).statusCode).toBe(400)
    expect((await post(body, sign(body, SECRET, Math.floor(Date.now() / 1000) - 3600))).statusCode).toBe(400)
    expect((await post(body, createHmac('sha256', SECRET).update(body).digest('hex'))).statusCode).toBe(400)
    expect((await post(body, '')).statusCode).toBe(400)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('pending')
  })

  it('⚠️ دفع بالمرجع يؤكد الحجز ويرسل بريد Zoom — مرة واحدة ولو أعيد الخبر، بلا أثر في سجل الأكاديمية', async () => {
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'stripe-early@test.local' } })
    const audits = await prisma.auditEvent.count()
    const body = event({ client_reference_id: ref(r.id), customer_details: { email: 'someone-else@test.local' } })
    const res = await post(body)
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toMatchObject({ action: 'confirmed', reference: ref(r.id) })
    const row = await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })
    expect(row).toMatchObject({ status: 'confirmed', payMethod: 'card', cardAmount: AI_JOBS.priceUsd * 100, cardCurrency: 'USD' })
    expect(row.cardPaidAt).not.toBeNull()
    expect(row.mailSentAt, 'تأكد بلا بريد').not.toBeNull()
    const mails = sent.filter((x) => x.mail.to === 'stripe-early@test.local')
    expect(mails).toHaveLength(1)
    expect(mails[0].mail.subject).toContain('تم تأكيد تسجيلك')
    expect(await prisma.auditEvent.count(), 'أثر في سجل الأكاديمية').toBe(audits)

    const again = await post(body)
    expect(again.json().action).toBe('duplicate')
    expect(sent.filter((x) => x.mail.to === 'stripe-early@test.local'), 'بريدان لخبر معاد').toHaveLength(1)
    expect((await app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${r.payToken}` })).json().status).toBe('confirmed')
  })

  it('⚠️ بلا مرجع: يطابق البريد إن كان المبلغ سعر الدورة — وإلا يحفظ في قائمة ما لم يطابق', async () => {
    const byMail = await pending('stripe-mail@test.local')
    const ok = await post(event({ customer_details: { email: 'Stripe-Mail@test.local' } }))
    expect(ok.json()).toMatchObject({ action: 'confirmed', reference: ref(byMail.id) })

    const cheap = await pending('stripe-cheap@test.local')
    const body = event({ customer_details: { email: 'stripe-cheap@test.local' }, amount_total: 500 })
    expect((await post(body)).json().action).toBe('unmatched')
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: cheap.id } })).cardPaidAt, 'بريد وحده بمبلغ آخر').toBeNull()
    const list = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json().stripe.unmatched
    expect(list[0]).toMatchObject({ email: 'stripe-cheap@test.local', amount: 500, currency: 'USD', reason: 'no_match' })
  })

  it('⚠️ مبلغ أقل من السعر بالمرجع: يكتب ويبقى للمراجعة — ولا يذكر بعدها', async () => {
    const r = await pending('stripe-held@test.local', { createdAt: new Date('2026-11-23T09:00:00.000Z') })
    const res = await post(event({ client_reference_id: ref(r.id), amount_total: 1000 }))
    expect(res.json().action).toBe('held')
    const row = await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })
    expect(row.status).toBe('pending')
    expect(row.cardAmount).toBe(1000)
    expect(dueReminder(row, new Date('2026-11-25T09:00:00.000Z')), 'ذكر من دفع').toBeNull()
    const o = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json()
    expect(o.registrations.find((x: { email: string }) => x.email === 'stripe-held@test.local')).toMatchObject({ cardAmount: 1000, cardCurrency: 'USD' })
  })

  it('⚠️ من حجز قبل 150$ يكفيه سعره يومها: 20$ تؤكد حجزه بالمرجع وبالبريد — و20$ لحجز بعده تبقى للمراجعة', async () => {
    const old = await pending('stripe-old-price@test.local', { createdAt: new Date('2026-11-27T10:00:00.000Z') })
    expect((await post(event({ client_reference_id: ref(old.id), amount_total: 2000 }))).json().action).toBe('confirmed')
    const oldByMail = await pending('stripe-old-mail@test.local', { createdAt: new Date('2026-11-27T10:00:00.000Z') })
    expect((await post(event({ customer_details: { email: 'stripe-old-mail@test.local' }, amount_total: 2000 }))).json())
      .toMatchObject({ action: 'confirmed', reference: ref(oldByMail.id) })
    const late = await pending('stripe-new-price@test.local', { createdAt: new Date('2026-12-04T10:00:00.000Z') })
    expect((await post(event({ client_reference_id: ref(late.id), amount_total: 2000 }))).json().action).toBe('held')
    expect((await post(event({ customer_details: { email: 'stripe-new-price@test.local' }, amount_total: 2000 }))).json().action, 'بريد وحده بسعر قديم')
      .toBe('unmatched')
  })

  it('⚠️ دفعة ثانية لحجز مدفوع تظهر في القائمة — وترفع منها بعد المطابقة', async () => {
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'stripe-early@test.local' } })
    const body = event({ client_reference_id: ref(r.id) })
    expect((await post(body)).json().action).toBe('second')
    const sessionId = (JSON.parse(body) as { data: { object: { id: string } } }).data.object.id
    let list = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json().stripe.unmatched
    expect(list.find((u: { sessionId: string }) => u.sessionId === sessionId)).toMatchObject({ reason: 'second', reference: ref(r.id) })
    list = (await asOwner('DELETE', `/api/v1/private/stripe/unmatched/${sessionId}`)).json().unmatched
    expect(list.find((u: { sessionId: string }) => u.sessionId === sessionId)).toBeUndefined()
    expect(sent.filter((x) => x.mail.to === 'stripe-early@test.local'), 'بريد ثان للدفعة الثانية').toHaveLength(1)
  })

  it('وما لم يقبض أو ليس دفعا لا يفعل شيئا — ويكتب أن الخبر وصل', async () => {
    const r = await pending('stripe-async@test.local')
    expect((await post(event({ client_reference_id: ref(r.id), payment_status: 'unpaid' }))).json().action).toBe('unpaid')
    expect((await post(event({}, 'payment_intent.created'))).json().action).toBe('ignored')
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('pending')
    const st = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json().stripe
    expect(st.lastEventType).toBe('payment_intent.created')
    expect(st.lastEventAt).not.toBeNull()
    /* والمتأخّرُ قبضُه يصل بخبرٍ ثانٍ فيتأكّد */
    const later = await post(event({ client_reference_id: ref(r.id) }, 'checkout.session.async_payment_succeeded'))
    expect(later.json().action).toBe('confirmed')
  })

  it('وصفحة الدفع تقول إن البطاقة تتأكد وحدها حين يربط — والفصل يعيدها باليد', async () => {
    await asOwner('PATCH', `/api/v1/private/courses/${AI_JOBS_SLUG}`, { cardUrl: 'https://buy.stripe.com/test_abc123' })
    const r = await pending('stripe-view@test.local')
    const url = `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${r.payToken}`
    expect((await app.inject({ method: 'GET', url })).json().cardAuto).toBe(true)
    expect((await asOwner('PUT', '/api/v1/private/stripe', { webhookSecret: '' })).json().ready).toBe(false)
    expect((await app.inject({ method: 'GET', url })).json().cardAuto).toBe(false)
    expect((await post(event({ client_reference_id: ref(r.id) }))).statusCode).toBe(503)
  })
})

/* ═══ ⑩ البطاقةُ مخفيّةٌ كلّيّا (٢١ نوفمبر ٢٠٢٦) ═══
   «أخفِ الدفعَ بالكارد كلّيّا الآن». والمفتاحُ مغلقٌ افتراضا — فالحارسُ هنا يقرأ الحالَ كما هو في الإنتاج. */
describe('⑩ البطاقة مخفية كليا', () => {
  it('⚠️ ولو بقي رابطها وStripe مربوطا: لا خيار في الصفحة ولا رابط الدفع ولا التذكير، ولا إعدادات في اللوحة', async () => {
    await prisma.privateCourse.update({ where: { slug: AI_JOBS_SLUG }, data: { cardUrl: 'https://buy.stripe.com/test_abc123' } })
    await asOwner('PUT', '/api/v1/private/stripe', { webhookSecret: 'whsec_testSecretForPrivateCourse123' })

    expect((await app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}` })).json().card).toBe(false)

    const chose = await prisma.privateRegistration.create({
      data: {
        courseSlug: AI_JOBS_SLUG, sectionKey: 'morning', fullName: 'رامي حداد', email: 'hidden-card@test.local',
        phone: '+971501234567', phoneCountry: 'AE', payToken: 'hidden-card-token-xxxxxxxx', payMethod: 'card',
        createdAt: new Date('2026-11-24T03:00:00.000Z'),
      },
    })
    const payUrl = `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${chose.payToken}`
    expect((await app.inject({ method: 'GET', url: payUrl })).json()).toMatchObject({ cardUrl: null, cardAuto: false, cardChosen: false })

    /* بلا صورة حوالة — فلا يمنع اختيارَ البطاقة شيءٌ غيرُ إخفائها */
    const fresh = await register({ email: 'hidden-card-2@test.local', phoneCountry: 'AE', phone: '501234567', proof: undefined })
    expect(fresh.json()).toMatchObject({ cardUrl: null, cardAuto: false })
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'hidden-card-2@test.local' } })
    await app.inject({ method: 'POST', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${row.payToken}/card` })
    expect(row.proofKey).toBeNull()
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })).payMethod, 'كتب اختيار بطاقة مخفية').toBeNull()

    await runPrivateCourseReminders(prisma, new Date('2026-11-25T09:00:00.000Z'))
    const mail = sent.filter((x) => x.mail.to === 'hidden-card@test.local').map((x) => x.mail)[0]
    expect(mail, 'لم يصله التذكير').toBeTruthy()
    expect(mail.html, 'البطاقة في بريد التذكير').not.toMatch(/بالبطاقة/)
    expect(mail.text).not.toMatch(/بالبطاقة/)

    expect((await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json().course.cardPayments).toBe(false)
  })
})

/* ═══ ⑪ من خارج الأردن في بريد التذكير (٢١ نوفمبر ٢٠٢٦) ═══
   «نفّذ ١»: CliQ داخل الأردن وحدَه والبطاقةُ مخفيّة — فمن رقمُه خارجَه يُدعى في التذكير إلى واتساب برقم مرجعه. */
describe('⑪ من خارج الأردن في التذكير', () => {
  it('⚠️ رقم خارج الأردن يصله سطر واتساب برقم مرجعه — ورقم أردني لا', async () => {
    const make = (email: string, phone: string, phoneCountry: string) => prisma.privateRegistration.create({
      data: {
        courseSlug: AI_JOBS_SLUG, sectionKey: 'morning', fullName: 'نور سالم', email, phone, phoneCountry,
        payToken: `abroad-${email}`.replace(/[^A-Za-z0-9_-]/g, '-').padEnd(24, 'x'), createdAt: new Date('2026-11-26T05:00:00.000Z'),
      },
    })
    const gulf = await make('abroad-gulf@test.local', '+966501234567', 'SA')
    const home = await make('abroad-home@test.local', '+962791234567', 'JO')
    await runPrivateCourseReminders(prisma, new Date('2026-11-27T09:00:00.000Z'))
    const mailTo = (e: string) => sent.filter((x) => x.mail.to === e).map((x) => x.mail)[0]
    const g = mailTo('abroad-gulf@test.local')
    expect(g, 'لم يصله التذكير').toBeTruthy()
    expect(g.html).toContain(ABROAD_PAY_LINE)
    expect(g.text).toContain(ABROAD_PAY_LINE)
    const ref = gulf.id.slice(0, 8).toUpperCase()
    expect(decodeURIComponent(g.text)).toContain(ref)
    expect(g.html).toContain('wa.me/962797708080')
    const h = mailTo('abroad-home@test.local')
    expect(h, 'لم يصله التذكير').toBeTruthy()
    expect(h.html, 'سطر الخارج لرقم أردني').not.toContain(ABROAD_PAY_LINE)
    void home
  })
})

/* ═══ ⑫ شخصان بسعر (٢١ نوفمبر ٢٠٢٦) ═══
   «نفّذ ٧ ولكن شخصين يكون السعر ٢٠ لأن السعر الأصلي ١٤». الحاجزُ يكتب صديقَه، فيُحجز لهما في الشعبة نفسِها، ويدفع ٢٠
   دينارا عنهما — وما يقع على أحدهما يقع على الآخر. */
describe('⑫ شخصان بسعر', () => {
  /* موقوفٌ منذ ١٥٠$ (٣ ديسمبر ٢٠٢٦) — ويُفتح هنا ليُحرس ما يقع لمن حجز اثنين قبله */
  beforeAll(() => setPairOpenForTests(true))
  afterAll(() => setPairOpenForTests(null))
  const REG = `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`
  const pairReg = (lead: string, friend: Record<string, unknown>, over: Record<string, unknown> = {}) => {
    ip += 1
    return app.inject({
      method: 'POST', url: REG, remoteAddress: `10.81.0.${ip}`,
      payload: {
        fullName: 'سامي عيسى', email: lead, phoneCountry: 'JO', phone: '0795555555', sectionKey: 'morning',
        friend: { fullName: 'ليث عيسى', phoneCountry: 'JO', phone: '0796666666', ...friend }, ...over,
      },
    })
  }
  const row = (email: string) => prisma.privateRegistration.findFirstOrThrow({ where: { email } })

  it('⚠️ يحجز للاثنين في الشعبة نفسها بسعر 20 دينارا — والحاجز يدفع عنهما', async () => {
    const res = await pairReg('pair-lead@test.local', { email: 'pair-friend@test.local' })
    expect(res.statusCode, res.body).toBe(201)
    expect(res.json()).toMatchObject({ amountJod: AI_JOBS.pair.priceJod, pair: { role: 'lead', firstName: 'ليث' } })
    const lead = await row('pair-lead@test.local')
    const friend = await row('pair-friend@test.local')
    expect(lead).toMatchObject({ pairId: lead.id, pairRole: 'lead', sectionKey: 'morning', status: 'pending' })
    expect(friend).toMatchObject({ pairId: lead.id, pairRole: 'friend', sectionKey: 'morning', status: 'pending', phone: '+962796666666' })
    expect(friend.payToken).not.toBe(lead.payToken)
    const pay = (t: string) => app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${t}` })
    expect((await pay(lead.payToken)).json()).toMatchObject({ amountJod: 20, pair: { role: 'lead', firstName: 'ليث' } })
    expect((await pay(friend.payToken)).json()).toMatchObject({ amountJod: 0, pair: { role: 'friend', firstName: 'سامي' } })
    expect(AI_JOBS.pair.priceJod).toBe(20)
  })

  it('⚠️ صديق خاطئ يرد ولا يحجز للحاجز شيئا — نفس بريده، ورقم خاطئ، ومؤكد من قبل', async () => {
    const before = await prisma.privateRegistration.count()
    expect((await pairReg('pair-x@test.local', { email: 'pair-x@test.local' })).statusCode).toBe(400)
    expect((await pairReg('pair-x@test.local', { email: 'pair-y@test.local', phone: '12345' })).statusCode).toBe(400)
    const sara = await prisma.privateRegistration.findFirstOrThrow({ where: { status: 'confirmed' } })
    expect((await pairReg('pair-x@test.local', { email: sara.email })).statusCode).toBe(409)
    expect(await prisma.privateRegistration.count(), 'حجز للحاجز بلا صديقه').toBe(before)
  })

  it('⚠️ تأكيد أحدهما يؤكد الاثنين ويصل كلا بريده — والرفض والإعادة ونقل الشعبة لهما معا', async () => {
    const lead = await row('pair-lead@test.local')
    const friend = await row('pair-friend@test.local')
    /* شعبةٌ واحدةٌ اليوم — فيُنقلان معا من شعبةٍ قديمةٍ (كالمسائيّة قبل إلغائها) إلى الصباحيّة */
    await prisma.privateRegistration.updateMany({ where: { id: { in: [lead.id, friend.id] } }, data: { sectionKey: 'evening' } })
    const moved = await asOwner('PATCH', `/api/v1/private/registrations/${friend.id}`, { sectionKey: 'morning' })
    expect(moved.statusCode, moved.body).toBe(200)
    expect((await row('pair-lead@test.local')).sectionKey).toBe('morning')
    expect((await asOwner('POST', `/api/v1/private/registrations/${friend.id}/reject`)).json().partners[0].status).toBe('rejected')
    expect((await row('pair-lead@test.local')).status).toBe('rejected')
    await asOwner('POST', `/api/v1/private/registrations/${lead.id}/reopen`)
    expect((await row('pair-friend@test.local')).status).toBe('pending')

    const res = await asOwner('POST', `/api/v1/private/registrations/${lead.id}/confirm`, { sendMail: true })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().partners).toHaveLength(1)
    expect((await row('pair-lead@test.local')).status).toBe('confirmed')
    expect((await row('pair-friend@test.local')).status).toBe('confirmed')
    expect(sent.filter((x) => x.mail.to === 'pair-lead@test.local')).toHaveLength(1)
    expect(sent.filter((x) => x.mail.to === 'pair-friend@test.local'), 'لم يصل الصديق بريده').toHaveLength(1)
  })

  it('⚠️ التذكير للحاجز وحده بسعر الاثنين — ولا تذكير إن رفع صديقه الحوالة', async () => {
    await pairReg('pair-r1@test.local', { email: 'pair-r2@test.local' })
    await pairReg('pair-p1@test.local', { email: 'pair-p2@test.local' })
    const AT = new Date('2026-11-28T09:00:00.000Z')
    for (const e of ['pair-r1@test.local', 'pair-r2@test.local', 'pair-p1@test.local', 'pair-p2@test.local']) {
      await prisma.privateRegistration.update({ where: { courseSlug_email: { courseSlug: AI_JOBS_SLUG, email: e } }, data: { createdAt: new Date('2026-11-27T05:00:00.000Z') } })
    }
    await prisma.privateRegistration.update({ where: { courseSlug_email: { courseSlug: AI_JOBS_SLUG, email: 'pair-p2@test.local' } }, data: { proofKey: 'private/paired.png' } })
    await runPrivateCourseReminders(prisma, AT)
    const to = (e: string) => sent.filter((x) => x.mail.to === e).map((x) => x.mail)
    expect(to('pair-r1@test.local')).toHaveLength(1)
    expect(to('pair-r1@test.local')[0].text).toContain('حوّل 20 دينار عنك وعن ليث')
    expect(to('pair-r2@test.local'), 'ذكر الصديق').toHaveLength(0)
    /* والحارسان كلاهما: الاستعلامُ يستثني الصديق، والدالّةُ تستثنيه لو وصلها */
    const friendRow = await row('pair-r2@test.local')
    expect(dueReminder({ ...friendRow, remindedAt: null, lastChanceAt: null }, AT), 'الدالة تذكر الصديق').toBeNull()
    expect(to('pair-p1@test.local'), 'ذكر من دفع عنه صديقه').toHaveLength(0)
  })

  it('وحذف أحدهما يفك الآخر بسعره هو — وExcel يقول من مع من', async () => {
    const x = await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}/export.xlsx`)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(x.rawPayload as never)
    const all = wb.getWorksheet('الكل')!
    const col = (all.getRow(1).values as unknown[]).indexOf('مع صديق')
    const cell = all.getRows(2, all.rowCount - 1)!.find((r) => r.getCell(2).value === 'pair-r1@test.local')!.getCell(col).value
    expect(cell).toBe('ليث عيسى (دفع عنهما)')

    const lead = await row('pair-r1@test.local')
    expect((await asOwner('DELETE', `/api/v1/private/registrations/${lead.id}`)).statusCode).toBe(200)
    const friend = await row('pair-r2@test.local')
    expect(friend).toMatchObject({ pairId: null, pairRole: null })
    const o = (await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)).json()
    expect(o.registrations.find((r: { email: string }) => r.email === 'pair-r2@test.local')).toMatchObject({ amountJod: 14, pairRole: null })
  })
})

/* ═══ ⑬ تسجيل الدورة لمن لا يستطيع الحضور (٢١ نوفمبر ٢٠٢٦) ═══
   «نفّذ ٨»: بعد الدورة يلصق رابطَ تسجيل الشعبة، ويصل مؤكَّديها بريدٌ به — مرّةً لكلّ رابط. */
describe('⑬ تسجيل الدورة', () => {
  const COURSE = `/api/v1/private/courses/${AI_JOBS_SLUG}`
  const REC = 'https://drive.google.com/file/d/rec-morning/view'

  it('⚠️ رابط التسجيل https وحده — ويحفظ لشعبته', async () => {
    expect((await asOwner('POST', `${COURSE}/sections/morning/recording/send`)).statusCode, 'إرسال بلا رابط').toBe(400)
    expect((await asOwner('PATCH', COURSE, { recordings: { morning: 'http://insecure.example/rec' } })).statusCode).toBe(400)
    expect((await asOwner('PATCH', COURSE, { recordings: { nope: REC } })).statusCode).toBe(400)
    const res = await asOwner('PATCH', COURSE, { recordings: { morning: REC } })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().course.sections.find((x: { key: string }) => x.key === 'morning').recording).toBe(REC)
  })

  it('⚠️ يصل المؤكدين في الشعبة وحدهم مرة لكل رابط — وتغيير الرابط يعيده', async () => {
    const confirmed = await prisma.privateRegistration.findMany({ where: { courseSlug: AI_JOBS_SLUG, sectionKey: 'morning', status: 'confirmed' } })
    expect(confirmed.length).toBeGreaterThan(0)
    const before = sent.length
    const res = await asOwner('POST', `${COURSE}/sections/morning/recording/send`)
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toMatchObject({ sent: confirmed.length, failed: 0 })
    const mails = sent.slice(before).map((x) => x.mail)
    expect(mails.map((m) => m.to).sort()).toEqual(confirmed.map((r) => r.email).sort())
    expect(mails[0].subject).toContain('تسجيل الدورة')
    expect(mails[0].html).toContain(REC)
    expect(mails[0].html, 'اسم الأكاديمية في بريد خاص').not.toMatch(/وجيز|wajeez/i)

    const again = await asOwner('POST', `${COURSE}/sections/morning/recording/send`)
    expect(again.json().sent, 'وصلهم مرتين').toBe(0)

    await asOwner('PATCH', COURSE, { recordings: { morning: `${REC}?v=2` } })
    const o = (await asOwner('GET', COURSE)).json()
    expect(o.registrations.filter((r: { recordingMissing: boolean }) => r.recordingMissing)).toHaveLength(confirmed.length)
    expect((await asOwner('POST', `${COURSE}/sections/morning/recording/send`)).json().sent).toBe(confirmed.length)
  })

  it('وبريد التأكيد يقول إن التسجيل يصل بعد الدورة', async () => {
    const mail = sent.find((x) => x.mail.subject.includes('تم تأكيد تسجيلك'))!.mail
    expect(mail.html).toContain('يصلك تسجيل الدورة على بريدك بعدها')
    expect(mail.text).toContain('يصلك تسجيل الدورة على بريدك بعدها')
  })
})

/* ═══ ⑭ إبلاغ Meta بالشراء حين يتأكد الحجز (٢١ نوفمبر ٢٠٢٦) ═══
   «نفّذ ٤»: حين يؤكَّد حجزٌ يُرسل الخادمُ إلى Meta حدثَ Purchase — مجزّأَ البريد والرقم، مرّةً واحدة، ولا يُسقط التأكيد. */
describe('⑭ إبلاغ Meta بالشراء', () => {
  beforeAll(() => setPairOpenForTests(true))
  afterAll(() => setPairOpenForTests(null))
  const TOKEN = 'EAAtestTokenForPrivateCourseConversionsApi1234567890'
  type SentEvent = { event_name: string; action_source: string; event_id: string; user_data: Record<string, string[] | string>; custom_data: Record<string, unknown> }
  const calls: { url: string; body: { data: SentEvent[]; access_token: string; test_event_code?: string } }[] = []
  let fail = false
  const sha = (v: string) => createHash('sha256').update(v).digest('hex')
  beforeAll(() => setMetaSenderForTests(async (url, body) => {
    calls.push({ url, body: body as never })
    return fail ? { ok: false, status: 400, text: JSON.stringify({ error: { message: 'Invalid OAuth access token' } }) } : { ok: true, status: 200, text: '{"events_received":1}' }
  }))
  afterAll(() => setMetaSenderForTests(null))
  const confirm = (id: string) => asOwner('POST', `/api/v1/private/registrations/${id}/confirm`, { sendMail: false })
  const reg = async (email: string, extra: Record<string, unknown> = {}) => {
    ip += 1
    const res = await app.inject({
      method: 'POST', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`, remoteAddress: `10.83.0.${ip}`,
      headers: { 'user-agent': 'Mozilla/5.0 (iPhone) MetaTest' },
      payload: { fullName: 'كريم يوسف حداد', email, phoneCountry: 'JO', phone: '0791112223', sectionKey: 'morning', ...extra },
    })
    /* والحجزُ يُبلَّغ في الخلفيّة (⑯) — يُنتظر فلا يختلط بعدّ أحداث الشراء */
    await settleMetaForTests()
    return res
  }

  it('⚠️ بلا رمز لا يخرج شيء — والتأكيد يتم', async () => {
    await reg('meta-none@test.local')
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'meta-none@test.local' } })
    expect((await confirm(r.id)).statusCode).toBe(200)
    expect(calls).toHaveLength(0)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })).metaSentAt).toBeNull()
  })

  it('⚠️ الرمز له وحده، ويحفظ مختوما ولا يعاد إلا مقنعا', async () => {
    const other = await app.inject({ method: 'PUT', url: '/api/v1/private/meta', payload: { token: TOKEN }, cookies: { wajeez_session: otherAdminToken } })
    expect(other.statusCode).toBe(404)
    expect((await asOwner('PUT', '/api/v1/private/meta', { token: 'short' })).statusCode).toBe(400)
    expect((await asOwner('PUT', '/api/v1/private/meta', { testCode: 'nope' })).statusCode).toBe(400)
    const res = await asOwner('PUT', '/api/v1/private/meta', { token: TOKEN, testCode: 'TEST4242' })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toMatchObject({ ready: true, source: 'db', tokenTail: '••••7890', testCode: 'TEST4242' })
    expect(res.body).not.toContain(TOKEN)
    const row = await prisma.integrationSetting.findUniqueOrThrow({ where: { provider: 'private_meta' } })
    expect(JSON.stringify(row.config), 'الرمز بنصه في القاعدة').not.toContain('ConversionsApi')
  })

  it('⚠️ التأكيد يرسل Purchase مجزأ البريد والرقم بكعكة البكسل ومتصفحه — مرة واحدة', async () => {
    const r1 = await reg('Meta-Buyer@test.local', { meta: { fbp: 'fb.1.1700000000000.1234567890', fbc: 'not-a-cookie' } })
    expect(r1.statusCode, r1.body).toBe(201)
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'meta-buyer@test.local' } })
    expect(r.metaClick).toMatchObject({ fbp: 'fb.1.1700000000000.1234567890', ua: 'Mozilla/5.0 (iPhone) MetaTest' })
    expect((r.metaClick as Record<string, unknown>).fbc, 'كعكة بصيغة خاطئة حفظت').toBeUndefined()

    const before = calls.length
    expect((await confirm(r.id)).statusCode).toBe(200)
    expect(calls.length - before).toBe(1)
    const call = calls[calls.length - 1]
    expect(call.url).toBe('https://graph.facebook.com/v23.0/1150707094391273/events')
    expect(call.body).toMatchObject({ access_token: TOKEN, test_event_code: 'TEST4242' })
    const ev = call.body.data[0]
    expect(ev).toMatchObject({ event_name: 'Purchase', action_source: 'website', event_id: `ai-jobs-purchase-${r.id}` })
    expect(ev.user_data.em).toEqual([sha('meta-buyer@test.local')])
    expect(ev.user_data.ph).toEqual([sha('962791112223')])
    expect(ev.user_data.fn).toEqual([sha('كريم')])
    expect(ev.user_data.ln).toEqual([sha('حداد')])
    expect(ev.user_data).toMatchObject({ fbp: 'fb.1.1700000000000.1234567890', client_user_agent: 'Mozilla/5.0 (iPhone) MetaTest' })
    expect(JSON.stringify(ev), 'البريد بنصه إلى Meta').not.toContain('meta-buyer@test.local')
    expect(ev.custom_data).toMatchObject({ currency: 'USD', value: AI_JOBS.priceUsd, num_items: 1 })
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })).metaSentAt).not.toBeNull()

    await asOwner('POST', `/api/v1/private/registrations/${r.id}/send`)
    await asOwner('POST', `/api/v1/private/registrations/${r.id}/meta`)
    expect(calls.length - before, 'أبلغ مرتين').toBe(1)
  })

  it('⚠️ الاثنان حدث واحد باسم من دفع بقيمة الاثنين', async () => {
    ip += 1
    await app.inject({
      method: 'POST', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`, remoteAddress: `10.83.1.${ip}`,
      payload: {
        fullName: 'منى سالم', email: 'meta-pair@test.local', phoneCountry: 'JO', phone: '0793334445', sectionKey: 'morning',
        friend: { fullName: 'هبة سالم', email: 'meta-pair-friend@test.local', phoneCountry: 'JO', phone: '0793334446' },
      },
    })
    await settleMetaForTests()
    const friend = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'meta-pair-friend@test.local' } })
    const before = calls.length
    await confirm(friend.id)
    expect(calls.length - before, 'حدث لكل منهما').toBe(1)
    const ev = calls[calls.length - 1].body.data[0]
    expect(ev.user_data.em).toEqual([sha('meta-pair@test.local')])
    expect(ev.custom_data).toMatchObject({ value: AI_JOBS.pair.priceUsd, num_items: 2 })
  })

  it('⚠️ إخفاق Meta لا يسقط التأكيد — يكتب ويعاد من اللوحة، والسابقون يبلغ عنهم مرة', async () => {
    await reg('meta-fail@test.local')
    const r = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'meta-fail@test.local' } })
    fail = true
    const res = await confirm(r.id)
    expect(res.statusCode).toBe(200)
    const row = await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })
    expect(row.status).toBe('confirmed')
    expect(row.metaError).toContain('Invalid OAuth access token')
    expect(row.metaSentAt).toBeNull()
    fail = false
    const retry = await asOwner('POST', `/api/v1/private/registrations/${r.id}/meta`)
    expect(retry.json()).toMatchObject({ report: { sent: true }, registration: { metaError: null } })

    /* ومن تأكّد قبل الرمز — يُبلَّغ عنه بزرٍّ واحد، ثمّ لا يبقى أحد */
    const pending = await asOwner('POST', `/api/v1/private/courses/${AI_JOBS_SLUG}/meta/report-pending`)
    expect(pending.statusCode, pending.body).toBe(200)
    expect(pending.json().sent).toBeGreaterThan(0)
    expect(pending.json().error).toBeNull()
    expect((await asOwner('POST', `/api/v1/private/courses/${AI_JOBS_SLUG}/meta/report-pending`)).json().sent).toBe(0)
    const friends = calls.flatMap((c) => c.body.data).filter((e) => e.user_data.em[0] === sha('meta-pair-friend@test.local'))
    expect(friends, 'أبلغ عن الصديق').toHaveLength(0)
  })
})

/* ═══ ⑯ الحجزُ يُبلَّغ لـMeta من الخادم — `Lead` (٣٠ نوفمبر ٢٠٢٦) ═══
   «نفّذ ١ و٢»: البكسلُ في المتصفّح يُحجب عند نحو ثلث الزوّار، فيرسل الخادمُ الحجزَ نفسَه بمعرّفٍ يرسله المتصفّحُ معه،
   فيعدّهما Meta حجزا واحدا. ولا ينتظره الحاجز، وما سقط تلحقه وظيفةُ العامل — بلا أثرٍ في سجلّ الأكاديميّة. */
describe('⑯ إبلاغ Meta بالحجز من الخادم', () => {
  beforeAll(() => setPairOpenForTests(true))
  afterAll(() => setPairOpenForTests(null))
  const TOKEN = 'EAAtestTokenForPrivateCourseConversionsApi1234567890'
  type SentEvent = { event_name: string; event_id: string; event_time: number; user_data: Record<string, string[] | string>; custom_data: Record<string, unknown> }
  const events: SentEvent[] = []
  let fail = false
  const sha = (v: string) => createHash('sha256').update(v).digest('hex')
  const leadsFor = (email: string) => events.filter((e) => e.event_name === 'Lead' && e.user_data.em[0] === sha(email))
  beforeAll(async () => {
    setMetaSenderForTests(async (_url, body) => {
      if (fail) return { ok: false, status: 400, text: JSON.stringify({ error: { message: 'Invalid OAuth access token' } }) }
      events.push(...(body as { data: SentEvent[] }).data)
      return { ok: true, status: 200, text: '{"events_received":1}' }
    })
    await asOwner('PUT', '/api/v1/private/meta', { token: TOKEN, testCode: '' })
  })
  afterAll(() => setMetaSenderForTests(null))
  const reserve = async (email: string, extra: Record<string, unknown> = {}) => {
    ip += 1
    const res = await app.inject({
      method: 'POST', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`, remoteAddress: `10.84.0.${ip}`,
      headers: { 'user-agent': 'Mozilla/5.0 (Android) LeadTest' },
      payload: { fullName: 'ليث عمر', email, phoneCountry: 'JO', phone: '0795556667', sectionKey: 'morning', meta: { fbp: 'fb.1.1700000000000.555' }, ...extra },
    })
    await settleMetaForTests()
    return res
  }

  it('⚠️ الحجز يرسل Lead بمعرف يعاد للمتصفح — مجزأ البريد، بقيمة الدورة، ومرة واحدة', async () => {
    const res = await reserve('lead-one@test.local')
    expect(res.statusCode, res.body).toBe(201)
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'lead-one@test.local' } })
    expect(res.json().leadEventId, 'المتصفح لا يعرف معرف حدث الخادم').toBe(leadEventId(row.id))
    const [ev, ...more] = leadsFor('lead-one@test.local')
    expect(more).toHaveLength(0)
    expect(ev).toMatchObject({ event_name: 'Lead', event_id: leadEventId(row.id) })
    expect(ev.user_data).toMatchObject({ fbp: 'fb.1.1700000000000.555', client_user_agent: 'Mozilla/5.0 (Android) LeadTest' })
    expect(ev.custom_data).toMatchObject({ currency: 'USD', value: AI_JOBS.priceUsd, num_items: 1 })
    expect(JSON.stringify(ev), 'البريد بنصه إلى Meta').not.toContain('lead-one@test.local')
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })).metaLeadAt).not.toBeNull()

    await reserve('lead-one@test.local')
    expect(leadsFor('lead-one@test.local'), 'حجز ثان بالبريد نفسه أبلغ مرتين').toHaveLength(1)
  })

  it('⚠️ والاثنان حجز واحد باسم من يدفع بقيمة الاثنين', async () => {
    await reserve('lead-pair@test.local', { friend: { fullName: 'رنا عمر', email: 'lead-pair-friend@test.local', phoneCountry: 'JO', phone: '0795556668' } })
    const [ev, ...more] = leadsFor('lead-pair@test.local')
    expect(more).toHaveLength(0)
    expect(ev.custom_data).toMatchObject({ value: AI_JOBS.pair.priceUsd, num_items: 2 })
    expect(leadsFor('lead-pair-friend@test.local'), 'حدث للصديق').toHaveLength(0)
  })

  it('⚠️ إخفاق Meta لا يمنع الحجز — وتلحقه وظيفة العامل بوقت حجزه، بلا أثر في سجل الأكاديمية', async () => {
    fail = true
    const res = await reserve('lead-late@test.local')
    fail = false
    expect(res.statusCode, res.body).toBe(201)
    const row = await prisma.privateRegistration.findFirstOrThrow({ where: { email: 'lead-late@test.local' } })
    expect(row.metaLeadAt).toBeNull()
    expect(leadsFor('lead-late@test.local')).toHaveLength(0)

    const out = await runJob(prisma, 'private_course_meta_leads')
    expect(out.done, JSON.stringify(out)).toBeGreaterThan(0)
    const [ev] = leadsFor('lead-late@test.local')
    expect(ev.event_time, 'وقت الحدث وقت الحجز').toBe(Math.floor(row.createdAt.getTime() / 1000))
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: row.id } })).metaLeadAt).not.toBeNull()
    expect(await prisma.auditEvent.count({ where: { action: 'worker.private_course_meta_leads' } }), 'أثر في سجل الأكاديمية').toBe(0)

    await runJob(prisma, 'private_course_meta_leads')
    expect(leadsFor('lead-late@test.local'), 'أبلغ مرتين').toHaveLength(1)
  })
})

/* ═══ ⑮ الموعدُ الجديد: السبت ٢٦ ديسمبر، شعبةٌ واحدةٌ صباحيّة (٢٩ نوفمبر ٢٠٢٦) ═══
   «change the date to be 25th of Dec» و«شعبة واحدة صباحية فقط». فمن تأكّد ووصله بريدٌ بالموعد القديم يُعرف في اللوحة،
   ويصله بإرسالٍ واحدٍ بريدُ «موعد جديد» ودعوةُ تقويمٍ تتحرّك — ومن سجّل في المسائيّة نُقل بالترحيل إلى الصباحيّة. */
describe('⑮ الموعد الجديد وشعبة واحدة', () => {
  const OVERVIEW = `/api/v1/private/courses/${AI_JOBS_SLUG}`
  const make = (email: string, data: Record<string, unknown> = {}) => prisma.privateRegistration.create({
    data: {
      courseSlug: AI_JOBS_SLUG, sectionKey: 'morning', fullName: 'رامي عيسى', email, phone: '+962791230000', phoneCountry: 'JO',
      payToken: `newdate-${email}`.replace(/[^A-Za-z0-9_-]/g, '-').padEnd(24, 'x'), ...data,
    },
  })

  it('⚠️ من وصله بريد بالموعد القديم يظهر في اللوحة — ويصله «موعد جديد» بتقويم يتحرك، مرة واحدة', async () => {
    const r = await make('old-date@test.local', { status: 'confirmed', confirmedAt: new Date('2026-11-25T10:00:00.000Z'), mailSentAt: new Date('2026-11-25T10:00:00.000Z') })
    const view = async () => (await asOwner('GET', OVERVIEW)).json().registrations.find((x: { email: string }) => x.email === 'old-date@test.local')
    expect((await view()).dateMissing).toBe(true)

    const before = sent.length
    const res = await asOwner('POST', `/api/v1/private/registrations/${r.id}/send`)
    expect(res.statusCode, res.body).toBe(200)
    const mail = sent.slice(before).find((x) => x.mail.to === 'old-date@test.local')!.mail
    expect(mail.subject).toBe('موعد جديد للدورة — السبت 26 ديسمبر 2026')
    expect(mail.html).toContain('تغيّر موعد الدورة')
    expect(mail.text).toContain('تغيّر موعد الدورة')
    expect(mail.ics).toContain('DTSTART:20261226T080000Z')
    expect(mail.ics, 'موعد ثان في تقويمه بدل تحريك الأول').toContain(`UID:ai-jobs-${r.id}@private-course`)
    expect((await view()).dateMissing).toBe(false)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })).mailCourseStart?.toISOString()).toBe('2026-12-26T08:00:00.000Z')

    await asOwner('POST', `/api/v1/private/registrations/${r.id}/send`)
    const again = sent.filter((x) => x.mail.to === 'old-date@test.local').map((x) => x.mail)
    expect(again[again.length - 1].subject, 'قيل «موعد جديد» لمن وصله الموعد الجديد').toContain('تم تأكيد تسجيلك')
  })

  it('⚠️ وأول تأكيد ليس «موعدا جديدا»', async () => {
    const r = await make('first-date@test.local')
    const before = sent.length
    await asOwner('POST', `/api/v1/private/registrations/${r.id}/confirm`, { sendMail: true })
    const mail = sent.slice(before).find((x) => x.mail.to === 'first-date@test.local')!.mail
    expect(mail.subject).toContain('تم تأكيد تسجيلك')
    expect(mail.html).not.toContain('تغيّر موعد الدورة')
  })

  it('⚠️ والترحيل ينقل من سجل في المسائية إلى الصباحية', async () => {
    const r = await make('was-evening@test.local', { sectionKey: 'evening' })
    const sql = readFileSync(join(process.cwd(), 'prisma/migrations/20261129100000_private_course_one_section/migration.sql'), 'utf8')
    const update = sql.split('\n').find((l) => l.startsWith('UPDATE "PrivateRegistration"'))!
    await prisma.$executeRawUnsafe(update)
    expect((await prisma.privateRegistration.findUniqueOrThrow({ where: { id: r.id } })).sectionKey).toBe('morning')
  })
})

/* ═══ ⑰ «لست جاهزا الآن؟» — برومبتٌ مجّانيّ وتذكيران قبل الدورة (٣٠ نوفمبر ٢٠٢٦) ═══
   «نفّذ ١ و٢»: من لم يحجز يكتب بريده فيصله «برومبت فحص الوظيفة» فورا، ثمّ تذكيرٌ قبل الدورة بأسبوع وآخرُ قبلها بيومين —
   ما لم يحجز أو يوقف التذكير برابط الرسالة. ولا أثرَ في سجلّ الأكاديميّة. */
describe('⑰ لست جاهزا الآن — البرومبت والتذكير', () => {
  const DAY = 86_400_000
  const START = Date.parse(AI_JOBS.sections[0].startsAt)
  /* ظهرُ عمّان (09:00Z) يومَ «قبل أسبوع» ويومَ «قبل يومين» */
  const WEEK_NOON = new Date(Date.parse('2026-12-19T09:00:00.000Z'))
  const LAST_NOON = new Date(Date.parse('2026-12-24T09:00:00.000Z'))
  const mailsTo = (email: string) => sent.filter((x) => x.mail.to === email).map((x) => x.mail)
  let n = 0
  const ask = (payload: Record<string, unknown>) => {
    ip += 1
    return app.inject({ method: 'POST', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/remind-me`, remoteAddress: `10.85.0.${ip}`, payload })
  }
  async function signup(createdAt: Date, data: Record<string, unknown> = {}) {
    n += 1
    return prisma.privateReminderSignup.create({
      data: { courseSlug: AI_JOBS_SLUG, email: `nudge-${n}@test.local`, unsubToken: `nudge${n}`.padEnd(24, 'x'), createdAt, ...data },
    })
  }
  const stamps = (id: string) => prisma.privateReminderSignup.findUniqueOrThrow({ where: { id } })
  /* Gmail مضبوط — فلا يتعلّق هذا الجزءُ بما قبله */
  beforeAll(async () => { await asOwner('PUT', '/api/v1/private/mail', { appPassword: 'abcd efgh ijkl mnop' }) })

  it('⚠️ الطلب يرسل البرومبت كاملا ورابط إيقاف — ولا عدد مقاعد ولا نسبة خصم ولا بلاك فرايدي، والخصم سطر واتساب وحده', async () => {
    expect((await ask({ email: 'not-an-email' })).statusCode).toBe(422)
    expect((await ask({ email: 'bot@test.local', website: 'http://spam' })).statusCode, 'حقل الفخ').toBe(400)
    const res = await ask({ email: 'Ready-Later@Test.local', source: 'Instagram · story' })
    expect(res.statusCode, res.body).toBe(201)
    expect(res.json()).toEqual({ ok: true, mailed: true })
    const row = await prisma.privateReminderSignup.findFirstOrThrow({ where: { email: 'ready-later@test.local' } })
    expect(row).toMatchObject({ source: 'Instagram · story', unsubscribedAt: null })
    expect(row.promptSentAt).not.toBeNull()
    const [mail, ...more] = mailsTo('ready-later@test.local')
    expect(more).toHaveLength(0)
    expect(mail.subject).toBe(JOB_CHECK_PROMPT_TITLE)
    expect(mail.text).toContain(JOB_CHECK_PROMPT)
    expect(mail.html).toContain('افحص الوظيفة بهذه المعايير')
    expect(mail.unsubscribeUrl).toMatch(new RegExp(`/api/v1/public/private-courses/${AI_JOBS_SLUG}/remind-me/stop/${row.unsubToken}$`))
    expect(mail.html).toContain(mail.unsubscribeUrl!)
    expect(mail.html).toContain('/ai-jobs?src=remind#register')
    /* النصُّ المرئيّ — لا وسومُ HTML («width:100%» ليس خصما). والخصمُ يُطلب على واتساب بسطره وحدَه (٣ ديسمبر ٢٠٢٦) */
    for (const body of [mail.html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' '), mail.text]) {
      expect(body).toContain(DISCOUNT_LINE)
      expect(body.split(DISCOUNT_LINE).join(' ')).not.toMatch(/متوفر\s*\d|آخر مقعدين|\d+\s*مقاعد|خصم|\d+%|black\s*friday|بلاك/i)
      expect(body).not.toMatch(/وجيز|wajeez/i)
    }

    /* وطلبٌ ثانٍ بالبريد نفسِه لا ينشئ صفّا ثانيا، ومصدرُه الأوّلُ يبقى */
    await ask({ email: 'ready-later@test.local' })
    expect(await prisma.privateReminderSignup.count({ where: { email: 'ready-later@test.local' } })).toBe(1)
    expect((await stamps(row.id)).source).toBe('Instagram · story')
  })

  it('⚠️ رابط الإيقاف يوقف التذكير بلا دخول — في المتصفح وبضغطة Gmail — وطلب جديد يعيده', async () => {
    await ask({ email: 'stop-me@test.local' })
    const row = await prisma.privateReminderSignup.findFirstOrThrow({ where: { email: 'stop-me@test.local' } })
    const url = `/api/v1/public/private-courses/${AI_JOBS_SLUG}/remind-me/stop/${row.unsubToken}`
    const page = await app.inject({ method: 'GET', url })
    expect(page.statusCode).toBe(200)
    expect(page.headers['content-type']).toMatch(/text\/html/)
    expect(page.body).toContain('أوقفنا التذكير')
    expect((await stamps(row.id)).unsubscribedAt).not.toBeNull()
    expect((await app.inject({ method: 'POST', url })).json()).toEqual({ ok: true })
    expect((await app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/remind-me/stop/${'z'.repeat(24)}` })).statusCode).toBe(404)
    await ask({ email: 'stop-me@test.local' })
    expect((await stamps(row.id)).unsubscribedAt, 'طلب جديد لم يعد التذكير').toBeNull()
  })

  it('⚠️ قبل أسبوع يذكر من طلب قبل يوم فأكثر — ولا من حجز ولا من أوقف ولا من طلب للتو، ولا ليلا', async () => {
    const early = await signup(new Date(Date.parse('2026-12-10T09:00:00.000Z')))
    const justNow = await signup(new Date(WEEK_NOON.getTime() - 3 * 3_600_000))
    const stopped = await signup(new Date(Date.parse('2026-12-10T09:00:00.000Z')), { unsubscribedAt: new Date() })
    const booked = await signup(new Date(Date.parse('2026-12-10T09:00:00.000Z')))
    await prisma.privateRegistration.create({
      data: { courseSlug: AI_JOBS_SLUG, sectionKey: 'morning', fullName: 'نور', email: booked.email, phone: '+962791234567', phoneCountry: 'JO', payToken: 'nudge-booked'.padEnd(24, 'x') },
    })

    expect((await runSignupReminders(prisma, new Date(WEEK_NOON.getTime() - DAY))).summaryAr, 'قبل موعده').toBe('ليس موعد تذكير')
    expect((await runSignupReminders(prisma, new Date(Date.parse('2026-12-19T20:00:00.000Z')))).summaryAr).toBe('خارج ساعات الإرسال')

    const out = await runSignupReminders(prisma, WEEK_NOON)
    expect(out.done, out.summaryAr).toBeGreaterThanOrEqual(1)
    const [mail, ...more] = mailsTo(early.email)
    expect(more).toHaveLength(0)
    expect(mail.subject).toBe(`باقي أسبوع على الدورة — ${AI_JOBS.dateLabel}`)
    expect(mail.text).toContain(AI_JOBS.dateLabel)
    expect(mail.text, 'البرومبت في كل تذكير').not.toContain(JOB_CHECK_PROMPT)
    expect(mail.unsubscribeUrl).toContain(early.unsubToken)
    expect((await stamps(early.id)).weekSentAt).toEqual(WEEK_NOON)
    for (const quiet of [justNow, stopped, booked]) expect(mailsTo(quiet.email), quiet.email).toHaveLength(0)

    await runSignupReminders(prisma, new Date(WEEK_NOON.getTime() + 3_600_000))
    expect(mailsTo(early.email), 'تكرر تذكير الأسبوع').toHaveLength(1)
  })

  it('⚠️ قبل يومين آخر تذكير — ومن فاته الأسبوع تصله الأخيرة وحدها، ثم لا شيء بعد بدء الدورة', async () => {
    const both = await signup(new Date(Date.parse('2026-12-10T09:00:00.000Z')), { weekSentAt: WEEK_NOON })
    const late = await signup(new Date(Date.parse('2026-12-21T09:00:00.000Z')))
    await runSignupReminders(prisma, LAST_NOON)
    expect(mailsTo(both.email).map((m) => m.subject)).toEqual([`بعد يومين: ${AI_JOBS.headline}`])
    expect(mailsTo(late.email).map((m) => m.subject)).toEqual([`بعد يومين: ${AI_JOBS.headline}`])
    expect((await stamps(late.id)).weekSentAt, 'كتب الأسبوع لمن لم يصله').toBeNull()
    expect((await stamps(late.id)).lastSentAt).toEqual(LAST_NOON)

    await runSignupReminders(prisma, new Date(LAST_NOON.getTime() + 3_600_000))
    expect(mailsTo(late.email), 'تكرر الأخير').toHaveLength(1)
    const after = await signup(new Date(Date.parse('2026-12-20T09:00:00.000Z')))
    expect(dueSignupReminder(after, new Date(START + 3_600_000)), 'بعد بدء الدورة').toBeNull()
  })

  it('⚠️ الوظيفة في العامل بلا أثر في سجل الأكاديمية — واللوحة تعدهم لصاحبها وحده', async () => {
    await runJob(prisma, 'private_course_signup_reminders', LAST_NOON)
    expect(await prisma.auditEvent.count({ where: { action: 'worker.private_course_signup_reminders' } }), 'أثر في سجل الأكاديمية').toBe(0)

    const res = await asOwner('GET', `/api/v1/private/courses/${AI_JOBS_SLUG}`)
    expect(res.statusCode).toBe(200)
    const signups = res.json().signups as { total: number; booked: number; stopped: number; rows: { email: string; booked: boolean }[] }
    expect(signups.total).toBe(await prisma.privateReminderSignup.count({ where: { courseSlug: AI_JOBS_SLUG } }))
    expect(signups.booked).toBeGreaterThanOrEqual(1)
    expect(signups.stopped).toBeGreaterThanOrEqual(1)
    const other = await app.inject({ method: 'GET', url: `/api/v1/private/courses/${AI_JOBS_SLUG}`, cookies: { wajeez_session: otherAdminToken } })
    expect(other.statusCode).toBe(404)
  })
})

/* ═══ ⑱ 150$ — ومن حجز قبله يبقى على سعره (٣ ديسمبر ٢٠٢٦) ═══
   قرارُ صاحب المنصّة: «اجعل السعر ١٥٠ دولار». ومن حجز قبله وُعد بـ١٤ دينارا: فلا يطالبه رابطُ الدفع ولا بريدُ التذكير بـ١٠٦. */
describe('⑱ 150$ ومن حجز قبله يبقى على سعره', () => {
  it('⚠️ ما يحوّل: 14 دينارا لمن حجز قبل 3 ديسمبر و106 لمن حجز بعده — في الحساب وفي رابط الدفع', async () => {
    expect(amountJodOf({ pairRole: null, createdAt: new Date('2026-11-27T10:00:00.000Z') })).toBe(14)
    expect(amountJodOf({ pairRole: null, createdAt: new Date('2026-12-04T10:00:00.000Z') })).toBe(AI_JOBS.priceJod)
    expect(amountJodOf({ pairRole: 'lead', createdAt: new Date('2026-12-04T10:00:00.000Z') })).toBe(AI_JOBS.pair.priceJod)
    expect(amountJodOf({ pairRole: 'friend', createdAt: new Date('2026-11-27T10:00:00.000Z') })).toBe(0)

    ip += 1
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`,
      remoteAddress: `10.79.0.${ip}`,
      payload: { fullName: 'رامي سالم', email: 'old-price@test.local', phoneCountry: 'JO', phone: '0795554433', sectionKey: 'morning' },
    })
    expect(res.statusCode, res.body).toBe(201)
    expect(res.json().amountJod, 'حجز اليوم بالسعر الجديد').toBe(AI_JOBS.priceJod)
    const payToken = res.json().payToken as string
    await prisma.privateRegistration.update({ where: { payToken }, data: { createdAt: new Date('2026-11-27T10:00:00.000Z') } })
    const pay = await app.inject({ method: 'GET', url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/pay/${payToken}` })
    expect(pay.statusCode, pay.body).toBe(200)
    expect(pay.json().amountJod, 'من حجز قبل القرار').toBe(14)
  })

  it('⚠️ «سجّل مع صديق» موقوف: طلب مكتوب باليد بصديق يرد ولا يحجز لأحد', async () => {
    expect(AI_JOBS.pairOpen).toBe(false)
    const before = await prisma.privateRegistration.count()
    ip += 1
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/public/private-courses/${AI_JOBS_SLUG}/registrations`,
      remoteAddress: `10.79.1.${ip}`,
      payload: {
        fullName: 'باسل عمر', email: 'pair-closed@test.local', phoneCountry: 'JO', phone: '0795554434', sectionKey: 'morning',
        friend: { fullName: 'زيد عمر', email: 'pair-closed-friend@test.local', phoneCountry: 'JO', phone: '0795554435' },
      },
    })
    expect(res.statusCode, res.body).toBe(409)
    expect(res.json().error.code).toBe('pair_closed')
    expect(await prisma.privateRegistration.count(), 'حجز لأحدهما').toBe(before)
  })
})
