/* إلغاءُ شعب المواسم القادمة دفعةً واحدة — على قاعدةٍ حقيقيّة (١ ديسمبر ٢٠٢٦).

   قرارُ صاحب المنصّة: إحدى عشرةَ شعبةً منشورةً لمواسمَ قادمةٍ تُلغى كلُّها («A»)، و«هل ستُبلغ المدرّبين؟»، ثمّ «أضف الزرّ».
   والعلّةُ في `src/application/trainer/future-cohort-cancel.ts`. فيُحرس:
   ① المعاينةُ الشعبُ المنشورةُ التي لم تبدأ وفصلُها غيرُ الجاري — لا شعبةُ الموسم الجاري، ولا ما بدأ، ولا المسودّة — ولا تلغي؛
   ② الإلغاءُ لما اختير وحدَه، بالسبب المكتوب: يصل مدرّبَها جرسٌ وبريدٌ به، ومتعلّميها الخبر — وما ليس في المعاينة يُتخطّى؛
   ③ ولا يعاين ولا يلغي إلّا من له `cohort.manage`. */

import { beforeAll, describe, expect, it } from 'vitest'
import type { PrismaClient } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { setupTestDb, testPrisma } from '../helpers/db'
import { AuthService } from '../../services/auth.service'
import { buildApp } from '../../http/app'
import { SESSION_COOKIE } from '../../http/auth-plugin'
import { TrainerReviewService } from '../../services/trainer-review.service'
import { FutureCohortCancelService } from '../../services/future-cohort-cancel.service'

let prisma: PrismaClient
let auth: AuthService
let app: FastifyInstance
const ACTOR = '00000000-0000-0000-0000-000000000019'
const COURSE = 'C-BIZ-101'
const STAMP = Date.now()
const PASS = 'Pass#12345'
const WEEK = 7 * 86_400_000
/* الثلاثاء ١ ديسمبر ٢٠٢٦ — في موسم الشتاء ٢٠٢٦/٢٠٢٧ */
const NOW = new Date('2026-12-01T09:00:00Z')
const REASON = 'نعيد تنظيم الدورات بمواسم ومواعيد ثابتة — سبب الاختبار'

const ids: Record<string, string> = {}
const learners: Record<string, string> = {}
let trainerUser = ''
let profileId = ''

async function cohortAt(key: string, firstAt: Date, status = 'open') {
  const c = await prisma.cohort.create({
    data: { courseId: COURSE, title: `مستقبلية ${key} ${STAMP}`, status, startsAt: firstAt, endsAt: new Date(firstAt.getTime() + 3 * WEEK) },
  })
  await prisma.cohortTrainer.create({ data: { cohortId: c.id, profileId, role: 'lead' } })
  for (let i = 0; i < 3; i++) {
    await prisma.cohortSession.create({ data: { cohortId: c.id, title: `لقاء ${i + 1}`, startsAt: new Date(firstAt.getTime() + i * WEEK) } })
  }
  const u = await prisma.user.create({ data: { email: `fc-l-${key}-${STAMP}@test.local`, passwordHash: 'x', displayName: 'متعلم' } })
  await prisma.enrollment.create({ data: { userId: u.id, cohortId: c.id, status: 'enrolled' } })
  ids[key] = c.id
  learners[key] = u.id
}

const svc = () => new FutureCohortCancelService(prisma)
const statusOf = async (key: string) => (await prisma.cohort.findUniqueOrThrow({ where: { id: ids[key] } })).status

beforeAll(async () => {
  await setupTestDb()
  prisma = await testPrisma()
  auth = new AuthService(prisma)
  app = await buildApp(prisma)
  const r = await new TrainerReviewService(prisma).createTrainerDirectly(ACTOR, { fullName: 'مدرب المواسم القادمة', email: `fc-t-${STAMP}@test.local` })
  profileId = r.profileId
  trainerUser = (await prisma.trainerProfile.findUniqueOrThrow({ where: { id: profileId } })).userId!
  await cohortAt('SPRING', new Date('2027-04-04T16:00:00Z'))
  await cohortAt('MARCH', new Date('2027-03-02T16:00:00Z'))
  await cohortAt('KEEP', new Date('2027-07-04T16:00:00Z'))
  await cohortAt('NOW', new Date('2026-12-13T16:00:00Z'))
  await cohortAt('DRAFT', new Date('2027-04-11T16:00:00Z'), 'draft')
}, 240_000)

describe('① المعاينة', () => {
  it('⚠️ المنشورة التي لم تبدأ وموسمها غير الجاري — لا شعبة الموسم الجاري ولا المسودة — ولا تلغي شيئا', async () => {
    const p = await svc().preview(NOW)
    const mine = p.rows.filter((r) => Object.values(ids).includes(r.cohortId)).map((r) => r.cohortId)
    expect(mine.sort()).toEqual(['SPRING', 'MARCH', 'KEEP'].map((k) => ids[k]).sort())
    expect(mine, 'عرضت شعبة الموسم الجاري').not.toContain(ids.NOW)
    expect(mine, 'عرضت مسودة').not.toContain(ids.DRAFT)
    expect(await statusOf('SPRING')).toBe('open')
  })
})

describe('② الإلغاء', () => {
  it('⚠️ يلغي ما اختير وحده بالسبب المكتوب — جرس وبريد للمدرب به، وخبر لمتعلميها — ويتخطى ما ليس في المعاينة', async () => {
    const r = await svc().cancel(ACTOR, { cohortIds: [ids.SPRING, ids.MARCH, ids.NOW], reasonAr: `  ${REASON}  ` }, NOW)
    expect(r.cancelled).toBe(2)
    expect(r.skipped.map((s) => s.cohortId)).toEqual([ids.NOW])
    expect(await statusOf('SPRING')).toBe('cancelled')
    expect(await statusOf('MARCH')).toBe('cancelled')
    expect(await statusOf('KEEP'), 'ألغي ما لم يختر').toBe('open')
    expect(await statusOf('NOW'), 'ألغيت شعبة الموسم الجاري').toBe('open')

    const told = await prisma.notification.findMany({ where: { userId: trainerUser, templateKey: 'cohort.cancelled.trainer', data: { path: ['cohortId'], equals: ids.SPRING } } })
    expect(told.map((n) => n.channel).sort(), 'لم يصل المدرب جرس وبريد').toEqual(['email', 'in_app'])
    expect(told[0].body).toContain(REASON)
    expect(await prisma.notification.count({ where: { userId: learners.SPRING, channel: 'in_app', templateKey: 'cohort.cancelled' } })).toBe(1)
    const audit = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'cohort.cancel.reason', entityId: ids.MARCH } })
    expect((audit.meta as { reasonAr?: string }).reasonAr).toBe(REASON)
  })

  it('⚠️ وبلا سبب لا يلغي شيئا', async () => {
    await expect(svc().cancel(ACTOR, { cohortIds: [ids.KEEP], reasonAr: '   ' }, NOW)).rejects.toThrow(/السبب/)
    expect(await statusOf('KEEP')).toBe('open')
  })
})

describe('③ الصلاحية', () => {
  it('⚠️ لا يعاين ولا يلغي إلا من له cohort.manage', async () => {
    const login = async (role: string) => {
      const email = `fc-${role}-${STAMP}@test.local`
      const u = await auth.register(email, PASS, role)
      await auth.setRoles(u.userId, [role])
      return `${SESSION_COOKIE}=${(await auth.login(email, PASS)).token}`
    }
    const finance = await login('finance')
    expect((await app.inject({ method: 'GET', url: '/api/admin/future-cohorts/preview', headers: { cookie: finance } })).statusCode).toBe(403)
    expect((await app.inject({
      method: 'POST', url: '/api/admin/future-cohorts/cancel', headers: { cookie: finance }, payload: { cohortIds: [ids.KEEP], reasonAr: REASON },
    })).statusCode).toBe(403)
    expect(await statusOf('KEEP')).toBe('open')
    const manager = await login('academic_manager')
    expect((await app.inject({ method: 'GET', url: '/api/admin/future-cohorts/preview', headers: { cookie: manager } })).statusCode).toBe(200)
  })
})
