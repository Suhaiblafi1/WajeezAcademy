/* ═══ إلغاءُ شعب المواسم القادمة دفعةً واحدة (١ ديسمبر ٢٠٢٦) ═══
   القرارُ وعلّتُه في `src/application/trainer/future-cohort-cancel.ts`. وهنا:
   · **المعاينة**: كلُّ شعبةٍ منشورةٍ (`ON_SITE_STATUSES`) لم تبدأ وفصلُها غيرُ الفصل الجاري (`latestStartedTerm`) — وما بلا فصلٍ
     ولا موعدٍ منها معها. ولا يُلغى بها شيء.
   · **الإلغاء**: لكلّ شعبةٍ اختيرت الإلغاءُ نفسُه الذي تفعله الإدارةُ من صفحتها (`CohortService.transition`) بالسبب المكتوب —
     فيصل مدرّبَها جرسٌ وبريدٌ به، ومتعلّميها الخبر، وتُرفع لقاءاتُها من التقاويم وZoom. وما بدأ أو أُلغي أو صار في الفصل الجاري
     بين المعاينة والإلغاء يُتخطّى ويُقال لماذا. */

import type { PrismaClient } from '@prisma/client'
import { AuthError } from './auth.service'
import { CohortService } from './cohort.service'
import { CohortMoveService } from './cohort-move.service'
import { ON_SITE_STATUSES } from '../../src/application/trainer/postpone-offer'
import { latestStartedTerm, termTitleAr } from '../../src/application/terms/season'
import { sameSeason } from '../../src/application/trainer/season-choice'

export interface FutureCohortRow {
  cohortId: string
  title: string
  trainersAr: string[]
  enrolled: number
  firstAt: string | null
  seasonAr: string | null
}

export class FutureCohortCancelService {
  private prisma: PrismaClient
  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async preview(now = new Date()): Promise<{ currentAr: string; rows: FutureCohortRow[] }> {
    const current = latestStartedTerm(now)
    const cohorts = await this.prisma.cohort.findMany({
      where: { status: { in: [...ON_SITE_STATUSES] } },
      select: {
        id: true, title: true, startsAt: true,
        sessions: { where: { status: { notIn: ['cancelled', 'done'] } }, orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true } },
        trainers: { select: { profile: { select: { userId: true, application: { select: { fullName: true } } } } } },
        _count: { select: { enrollments: { where: { status: { not: 'dropped' } } } } },
      },
    })
    const moves = new CohortMoveService(this.prisma)
    const rows: { at: number; row: FutureCohortRow }[] = []
    for (const c of cohorts) {
      const times = [c.sessions[0]?.startsAt, c.startsAt].filter((d): d is Date => Boolean(d))
      const first = times.length ? new Date(Math.min(...times.map((d) => d.getTime()))) : null
      if (first && first.getTime() <= now.getTime()) continue
      const w = await moves.where(c.id)
      if (sameSeason(w.current, current)) continue
      rows.push({
        at: first?.getTime() ?? Number.MAX_SAFE_INTEGER,
        row: {
          cohortId: c.id, title: c.title,
          trainersAr: c.trainers.map((t) => t.profile.application.fullName),
          enrolled: c._count.enrollments,
          firstAt: first?.toISOString() ?? null,
          seasonAr: w.current ? termTitleAr(w.current.year, w.current.season) : null,
        },
      })
    }
    rows.sort((a, b) => a.at - b.at || a.row.title.localeCompare(b.row.title))
    return { currentAr: termTitleAr(current.year, current.season), rows: rows.map((x) => x.row) }
  }

  async cancel(actorId: string, input: { cohortIds: string[]; reasonAr: string }, now = new Date()) {
    const reasonAr = input.reasonAr.trim()
    if (!reasonAr) throw new AuthError('no_reason', 'اكتب السبب — يصل المدرب كما هو')
    const allowed = new Set((await this.preview(now)).rows.map((r) => r.cohortId))
    const cohorts = new CohortService(this.prisma)
    const cancelled: string[] = []
    const skipped: { cohortId: string; reasonAr: string }[] = []
    for (const id of new Set(input.cohortIds)) {
      if (!allowed.has(id)) { skipped.push({ cohortId: id, reasonAr: 'بدأت أو ألغيت أو صارت في الموسم الجاري' }); continue }
      await cohorts.transition(id, 'cancelled', actorId, 'إلغاء شعب المواسم القادمة', { reasonAr, now })
      cancelled.push(id)
    }
    return { cancelled: cancelled.length, skipped }
  }
}
