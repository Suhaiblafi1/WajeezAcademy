/* «ألغ شعب المواسم القادمة» — الشاشة (١ ديسمبر ٢٠٢٦). والأثرُ يحرسه `server/tests/learning/future-cohort-cancel.test.ts`.
   يعاين ولا يلغي، والشعبُ كلُّها مختارة، والسببُ يُحرَّر ويُرسل كما كُتب، والإلغاءُ بعد تأكيدٍ يقول كم شعبةً وكم مدرّبا. */

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CASE_MARKS } from '@/application/text/plain-ar'
import { FUTURE_CANCEL_DEFAULT_REASON_AR, futureCancelConfirmAr } from '@/application/trainer/future-cohort-cancel'

const code = (p: string) => readFileSync(join(process.cwd(), p), 'utf8').replace(/\{?\/\*[\s\S]*?\*\/\}?/g, '').replace(/^\s*\/\/.*$/gm, '')
const box = code('src/components/admin/FutureCohortCancelBox.tsx')

describe('ألغ شعب المواسم القادمة', () => {
  it('⚠️ في «تبدأ قريبا» تحت سؤال الموسم، يعاين أولا، والشعب كلها مختارة', () => {
    expect(code('src/components/admin/UpcomingCohorts.tsx')).toMatch(/<SeasonChoiceBox [^\n]*\/>\s*<FutureCohortCancelBox /)
    expect(box).toContain('apiGet<Preview>("/api/admin/future-cohorts/preview")')
    expect(box).toContain('setPicked(new Set(p.rows.map((r) => r.cohortId)))')
  })

  it('⚠️ لا إلغاء بضغطة الزر — تأكيد يقول كم شعبة وكم مدربا، ثم «نعم، ألغها» يرسل السبب كما كتب', () => {
    expect(box.match(/"\/api\/admin\/future-cohorts\/cancel"/g)).toHaveLength(1)
    expect(box).toMatch(/!confirming \? \(\s*<Button tone="danger"[^>]*onClick=\{\(\) => setConfirming\(true\)\}>/)
    expect(box).toMatch(/\{futureCancelConfirmAr\(chosen\.length, trainers\)\}<\/span>\s*<Button tone="danger" loading=\{busy\} onClick=\{\(\) => void cancel\(\)\}>نعم، ألغها<\/Button>/)
    expect(box).toContain('{ cohortIds: chosen.map((c) => c.cohortId), reasonAr: reason.trim() }')
    expect(box).toContain('useState(FUTURE_CANCEL_DEFAULT_REASON_AR)')
    expect(futureCancelConfirmAr(11, 9)).toBe('تلغى 11 شعبة الآن، ويصل 9 مدربين جرس وبريد بالسبب، ومتعلميها الخبر. متأكد؟')
  })

  it('⚠️ نصوص بلا تشكيل إعرابي، ولا «عرضك»', () => {
    const lib = code('src/application/trainer/future-cohort-cancel.ts')
    for (const src of [box, lib]) expect(new RegExp(CASE_MARKS.source).test(src.replace(/[^؀-ۿ\s]/g, ' '))).toBe(false)
    expect(FUTURE_CANCEL_DEFAULT_REASON_AR).not.toContain('عرضك')
  })
})
