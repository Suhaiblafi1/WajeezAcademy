/* ═══ صفحةُ دورة صاحب المنصّة الخاصّة — ما لا يُرى إلّا بقراءة (١٩ نوفمبر ٢٠٢٦) ═══

   ① **الرقمُ بمفتاح الدولة** — قرارُه: «الرقم يجب أن يكون بمفتاح الدولة». والقاعدةُ واحدةٌ تقرؤها الصفحةُ والخادم.
   ② **معاينةُ الرابط** — الرابطُ يُنشر في واتساب، وزاحفُه لا يشغّل جافاسكربت: عنوانُ الدورة وصورتُها لا وجهُ الأكاديميّة.
   ③ **النصُّ بلا تشكيل** — قرارُه (١١ أكتوبر ٢٠٢٦)، والمنشورُ الأصليُّ فيه «مبكراً» و«بُعد».
   ④ **ولا تُعرض المساحةُ الخاصّةُ في شريط الإدارة** — رابطُها لصاحبها وحدَه. */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizePhone } from '@/application/private-course/phone'
import { renderAiJobsPage } from '@/application/private-course/landing-seo'
import { ABROAD_PAY_LINE, AI_JOBS, AI_JOBS_SEO, PRICE_BEFORE, abroadPayMessage, priceJodFor, shareInviteText, singlePriceAt } from '@/application/private-course/ai-jobs'
import { ABROAD_FAQ, CARD_FAQ, FAQS, faqsFor } from '@/pages/ai-jobs/content'
import { readSource } from '@/application/private-course/source'
import { allSections } from '@/pages/admin/nav-map'
import { PUBLIC_PAGES } from '@/application/site/public-pages'
import { markedTexts } from '../helpers/marked-text'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
/** الشيفرةُ بلا تعليقاتها — فلا يمرّ حارسٌ بكلمةٍ في تعليق */
const codeOf = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

describe('① الرقم بمفتاح الدولة', () => {
  it('صفر البداية والمسافات تسقط، والمحفوظ بالمفتاح', () => {
    expect(normalizePhone('JO', '079 123 4567')).toMatchObject({ ok: true, e164: '+962791234567' })
  })

  it('ومن لصق رقمه كاملا بمفتاحه أو بـ00 يقبل', () => {
    expect(normalizePhone('AE', '+971 50 123 4567')).toMatchObject({ ok: true, e164: '+971501234567' })
    expect(normalizePhone('AE', '00971501234567')).toMatchObject({ ok: true, e164: '+971501234567' })
  })

  it('والأرقام الهندية تقرأ', () => {
    expect(normalizePhone('KW', '٥١٢٣٤٥٦٧')).toMatchObject({ ok: true, e164: '+96551234567' })
  })

  it('⚠️ ورقم بلد آخر باسم بلده يرد — لا يحفظ رقم سعودي على مفتاح الأردن', () => {
    const r = normalizePhone('JO', '+966512345678')
    expect(r.ok).toBe(false)
  })

  it('⚠️ وطول لا يطابق بلده يرد بمثال', () => {
    const r = normalizePhone('SA', '51234')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('512345678')
  })

  it('وبلد لا نعرف أطواله يقبل بالحد العام', () => {
    expect(normalizePhone('NZ', '211234567')).toMatchObject({ ok: true, e164: '+64211234567' })
  })
})

describe('② معاينة الرابط', () => {
  const template = read('index.html').replace(/%VITE_SITE_ORIGIN%/g, 'https://www.wajeezacademy.com')
  const html = renderAiJobsPage(template, 'https://www.wajeezacademy.com')

  it('عنوان الدورة وصورة منشورها — بلا ذيل اسم الأكاديمية', () => {
    expect(html).toContain(`<title>${AI_JOBS_SEO.title}</title>`)
    expect(html).toContain(`<meta property="og:title" content="${AI_JOBS_SEO.title}" />`)
    expect(html).toContain('<meta property="og:image" content="https://www.wajeezacademy.com/campaigns/ai-jobs/og-v5.jpg" />')
    expect(html).not.toMatch(/<title>[^<]*أكاديمية وجيز/)
    expect(html).toContain('<link rel="canonical" href="https://www.wajeezacademy.com/ai-jobs" />')
  })

  it('والصورتان في المستودع', () => {
    const files = readdirSync(join(process.cwd(), 'public/campaigns/ai-jobs'))
    expect(files.sort()).toEqual(['og-v5.jpg', 'suhaib.jpg'])
  })

  it('وليست في صفحات الأكاديمية العامة ولا خريطة موقعها', () => {
    expect(PUBLIC_PAGES.map((p) => p.path)).not.toContain('/ai-jobs')
  })

  it('والتهيئة تكتبها بعد كل بناء', () => {
    expect(read('scripts/prerender-seo.ts')).toMatch(/write\(AI_JOBS_PATH, renderAiJobsPage\(template, ORIGIN\)\)/)
  })
})

describe('③ النص بلا تشكيل', () => {
  for (const f of [
    'src/pages/ai-jobs/AiJobs.tsx',
    'src/pages/ai-jobs/RegisterForm.tsx',
    'src/pages/ai-jobs/content.ts',
    'src/pages/private/PrivateWorkspace.tsx',
    'src/application/private-course/ai-jobs.ts',
    'server/services/private-course/confirmation-mail.ts',
    /* «لست جاهزا الآن؟» — الصندوقُ والبرومبتُ ورسائلُه (٣٠ نوفمبر ٢٠٢٦) */
    'src/pages/ai-jobs/RemindMe.tsx',
    'src/application/private-course/job-check-prompt.ts',
    'server/services/private-course/remind-me-mail.ts',
    'server/services/private-course/remind-me.service.ts',
  ]) {
    it(f, () => {
      expect(markedTexts(f, read(f))).toEqual([])
    })
  }
})

describe('④ المساحة الخاصة خارج شريط الإدارة', () => {
  it('لا بند لـ /private في أقسام الإدارة', () => {
    const all = allSections.flatMap((s) => s.items.map((i) => i.to))
    expect(all).not.toContain('/private')
  })

  it('والشعبة بتوقيت عمّان (+3): 11 صباحا إلى 3 عصرا', () => {
    expect(AI_JOBS.sections.map((s) => new Date(s.startsAt).getUTCHours() + 3)).toEqual([11])
    expect(AI_JOBS.sections.map((s) => new Date(s.endsAt).getUTCHours() + 3)).toEqual([15])
  })

  it('⚠️ السبت 26 ديسمبر، شعبة واحدة صباحية (٢٩ نوفمبر ٢٠٢٦)', () => {
    /* «شعبة واحدة صباحية فقط»، ثم «الشعبة يجب أن تكون ٢٦ يوم السبت بدلا من الجمعة» */
    expect(AI_JOBS.sections.map((s) => s.key)).toEqual(['morning'])
    const start = new Date(AI_JOBS.sections[0].startsAt)
    expect(start.toISOString().slice(0, 10)).toBe('2026-12-26')
    expect(start.getUTCDay(), 'ليس يوم سبت').toBe(6)
    expect(AI_JOBS.dateLabel).toBe('السبت 26 ديسمبر 2026')
    expect(FAQS.map((f) => f.q).join(' '), 'سؤال عن يوم غير يوم الدورة').not.toMatch(/الجمعة|الأحد|الخميس/)
    const form = read('src/pages/ai-jobs/RegisterForm.tsx')
    expect(form, 'سؤال عن شعبة لا خيار فيها').toMatch(/AI_JOBS\.sections\.length === 1 \? \(\s*<div className="aij-field">\s*<span className="aij-label">موعد الدورة/)
    expect(codeOf(read('src/pages/ai-jobs/AiJobs.tsx')), 'وعد بشعبتين').not.toMatch(/شعبتين/)
  })
})

/* ═══ ⑤ لا عدّاد مقاعد — قرارُ صاحب المنصّة (٢٩ نوفمبر ٢٠٢٦): «Delete the counting» ═══
   كان جدولا معلنا ينقص مقعدين كلَّ يوم حتى «آخر مقعدين» (١٩ نوفمبر ٢٠٢٦)، فيبقى «آخر مقعدين» أسابيعَ قبل الدورة. */
describe('⑤ لا عداد مقاعد في الصفحة', () => {
  it('⚠️ لا عدد مقاعد في أي ملف من الصفحة — ولا مكون يعرضه ولا دالة تحسبه', async () => {
    const mod: Record<string, unknown> = await import('@/application/private-course/ai-jobs')
    expect(Object.keys(mod), 'دالة تحسب المقاعد').not.toEqual(expect.arrayContaining(['seatsLeft']))
    expect(Object.keys(mod), 'دالة تصوغ عدد المقاعد').not.toEqual(expect.arrayContaining(['seatsLabel']))
    expect(Object.keys(AI_JOBS), 'جدول المقاعد').not.toContain('seats')
    expect(existsSync(join(process.cwd(), 'src/pages/ai-jobs/Seats.tsx')), 'مكون المقاعد').toBe(false)
    for (const f of readdirSync(join(process.cwd(), 'src/pages/ai-jobs')).filter((n) => n.endsWith('.tsx'))) {
      const code = codeOf(read(`src/pages/ai-jobs/${f}`))
      expect(code, f).not.toMatch(/متوفر\s*\{?\s*\d|آخر مقعدين|مقعدان|\d+\s*مقاعد|from '\.\/Seats'/)
    }
  })

  it('ولا عداد وقت باق في الصفحة، والتسجيل «حتى نفاد المقاعد»', () => {
    /* كان «الخصم حتى نفاد المقاعد» — ونُزع الخصمُ بقرار ٢٣ نوفمبر ٢٠٢٦ (⑪)، وبقي حدُّ التسجيل */
    const page = read('src/pages/ai-jobs/AiJobs.tsx')
    expect(page).not.toMatch(/موعد الدورة/)
    expect(page).toMatch(/<span>التسجيل حتى نفاد المقاعد<\/span>/)
  })
})

/* ═══ ⑥ ما يزيد البيع — قرارُ صاحب المنصّة (٢٠ نوفمبر ٢٠٢٦): «ابدأ بالأوّل ونفّذ ٤ و٥ و٦ و٨» ═══ */
describe('⑥ احجز أولا، ومن أين جاء، ولمن الدورة، والضمان، وواتساب', () => {
  it('⚠️ المصدر من ?src= أولا، ثم utm، ثم الموقع الذي أحاله', async () => {
    const { readSource } = await import('@/application/private-course/source')
    expect(readSource('?src=ig&utm_campaign=bf1', '', 'www.wajeezacademy.com')).toBe('Instagram · bf1')
    expect(readSource('?utm_source=linkedin&utm_medium=post', 'https://www.google.com/', 'www.wajeezacademy.com')).toBe('LinkedIn · post')
    expect(readSource('', 'https://l.instagram.com/?u=x', 'www.wajeezacademy.com')).toBe('Instagram')
    expect(readSource('', 'https://lnkd.in/abc', 'www.wajeezacademy.com')).toBe('LinkedIn')
    expect(readSource('?fbclid=123', '', 'www.wajeezacademy.com')).toBe('Facebook/Instagram')
  })

  it('⚠️ والدخول المباشر أو من الموقع نفسه لا مصدر له — ولا يطابق اسما جزءا من نطاق', async () => {
    const { readSource } = await import('@/application/private-course/source')
    expect(readSource('', '', 'www.wajeezacademy.com')).toBeNull()
    expect(readSource('', 'https://www.wajeezacademy.com/grant', 'www.wajeezacademy.com')).toBeNull()
    expect(readSource('', 'https://notinstagram.com.evil.io/', 'www.wajeezacademy.com')).toBe('notinstagram.com.evil.io')
  })

  it('⚠️ النموذج فيه صورة الحوالة اختيارية — من حوّل يرفعها معه، ومن لم يحوّل يحجز وتأتيه الخطوة الثانية', () => {
    /* قرارُ صاحب المنصّة (٢١ نوفمبر ٢٠٢٦): «اعمل فورم التسجيل مع رفع صورة الحوالة» — والحجزُ بلاها باقٍ */
    const form = read('src/pages/ai-jobs/RegisterForm.tsx')
    expect(form).toMatch(/<ProofDrop id="aij-proof"/)
    expect(form).toMatch(/\.\.\.\(proof \? \{ proof: \{ name: proof\.name, base64: proof\.base64 \} \} : \{\}\)/)
    /* والصورةُ حوالةُ CliQ وحدَها — لا سؤالَ «دفعت بالبطاقة» (٢١ نوفمبر ٢٠٢٦) */
    expect(form, 'عاد سؤال «دفعت بالبطاقة» مع الصورة').not.toMatch(/name="paid-by"|payMethod/)
    expect(form, 'صارت الصورة شرطا للحجز').not.toMatch(/e\.proof = /)
    expect(form).toMatch(/<PayStep /)
    expect(form).toMatch(/storedSource\(\)/)
    expect(read('src/pages/ai-jobs/ProofDrop.tsx')).toMatch(/type="file"/)
  })

  it('⚠️ واسم الدولة كاملا في الهاتف: الدولة فوق الرقم في الشاشة الضيقة', () => {
    /* «الأردن» كان يُقصّ «أردن» (٢١ نوفمبر ٢٠٢٦) — والقياسُ على كلّ دولةٍ عربيّة من 320 إلى 1366 بكسل */
    const css = read('src/pages/ai-jobs/ai-jobs.css')
    const narrow = /@media \(max-width: (\d+)px\) \{ \.aij-phone \{ grid-template-columns: minmax\(0, 1fr\); \} \}/.exec(css)
    expect(narrow, 'الدولة والرقم متجاوران في الهاتف').not.toBeNull()
    expect(Number(narrow![1])).toBeGreaterThanOrEqual(480)
    expect(css.indexOf(narrow![0]), 'قاعدة الهاتف قبل القاعدة العامة فتغلبها').toBeGreaterThan(css.indexOf('.aij-phone { display: grid;'))
  })

  it('ورابط الدفع صفحة عامة قبل حارس الأدوار', () => {
    const app = read('src/App.tsx')
    const route = app.indexOf('path="/ai-jobs/pay/:token"')
    expect(route).toBeGreaterThan(0)
    expect(route).toBeLessThan(app.indexOf('<RequireRole'))
  })

  it('ولمن هذه الدورة، والضمان في العرض والنتيجة والأسئلة، وواتساب ثابت', () => {
    const page = read('src/pages/ai-jobs/AiJobs.tsx')
    expect(page).toMatch(/WHO\.map/)
    expect((page.match(/GUARANTEE\.text/g) ?? []).length).toBe(2)
    expect(read('src/pages/ai-jobs/content.ts')).toMatch(/q: 'ماذا لو لم أستفد؟'/)
    expect(page).toMatch(/className=\{`aij-wa/)
  })
})

/* ═══ ⑦ الدفع بالبطاقة لمن هو خارج الأردن (٢١ نوفمبر ٢٠٢٦) ═══ */
describe('⑦ الدفع بالبطاقة', () => {
  const step = read('src/pages/ai-jobs/PayStep.tsx')
  const page = read('src/pages/ai-jobs/AiJobs.tsx')

  it('⚠️ خطوة الدفع تقدم البطاقة أولا لمن رقمه خارج الأردن أو اختارها — وCliQ لغيره', () => {
    expect(step).toMatch(/useState<Method>\(info\.cardUrl && \(info\.abroad \|\| info\.cardChosen\) \? 'card' : 'cliq'\)/)
  })

  it('⚠️ والبطاقة زر دفع وحده — لا إيصال يرفع لها، ويكتب أنه ذهب إليها', () => {
    /* قرارُ صاحب المنصّة (٢١ نوفمبر ٢٠٢٦): «الغ خيار البطاقة لأنه لو دفع يصل له التأكيد مباشرة، لا حاجة ليثبته» */
    const branch = /\{card\s*\? \(([\s\S]*?)\)\s*: \(/.exec(step)?.[1] ?? ''
    expect(branch).toMatch(/href=\{info\.cardUrl!\}[^>]*onClick=\{goCard\}/)
    expect(branch, 'عاد رفع إيصال البطاقة').not.toMatch(/<ProofDrop|type="submit"/)
    expect(step).toMatch(/\/pay\/\$\{token\}\/card`/)
    expect(step, 'عاد إرسال طريقة الدفع مع الصورة').not.toMatch(/payMethod:/)
  })

  it('⚠️ والبطاقة مخفية كليا: إعداداتها في اللوحة لا تظهر إلا بمفتاحها', () => {
    /* «أخفِ الدفعَ بالكارد كلّيّا الآن» (٢١ نوفمبر ٢٠٢٦) — والمفتاحُ في الخادم (`CARD_PAYMENTS`) */
    const panel = read('src/pages/private/PrivateWorkspace.tsx')
    const gate = /\{data\.course\.cardPayments && \(([\s\S]*?)\)\}/.exec(panel)?.[1] ?? ''
    expect(gate).toMatch(/<CardLink /)
    expect(gate).toMatch(/<StripeAuto /)
    expect((panel.match(/<CardLink /g) ?? []).length, 'إعداد البطاقة خارج المفتاح').toBe(1)
    expect((panel.match(/<StripeAuto /g) ?? []).length, 'ربط Stripe خارج المفتاح').toBe(1)
    expect(read('server/services/private-course/registration.service.ts')).toMatch(/^const CARD_PAYMENTS = false$/m)
  })

  it('⚠️ وحين يربط Stripe يقال للحاجز إن مقعده يتأكد وحده — وإلا إننا نؤكده', () => {
    /* «نعم اربط Stripe ليتأكّد تلقائيّا» (٢١ نوفمبر ٢٠٢٦) — والوعدُ بالتلقائيّ لا يُقال بلا ربط */
    const branch = /\{card\s*\? \(([\s\S]*?)\)\s*: \(/.exec(step)?.[1] ?? ''
    expect(branch).toMatch(/info\.cardAuto\s*\?\s*'يتأكد مقعدك تلقائيا/)
    expect(step).not.toMatch(/'يتأكد مقعدك تلقائيا[^']*'\s*:\s*'يتأكد/)
  })

  it('⚠️ ولا خيار بطاقة بلا رابط — لا زر يقود إلى لا شيء', () => {
    expect(step).toMatch(/\{info\.cardUrl && \(\s*<div className="aij-methods"/)
    expect(step).toMatch(/const card = method === 'card' && Boolean\(info\.cardUrl\)/)
    expect(page).toMatch(/\{card && \(\s*<p className="aij-card-note">/)
    expect(page).toMatch(/faqsFor\(card\)\.map/)
  })
})

/* ═══ ⑨ لزيادة التسجيل: من خارج الأردن، و«سجّل معي»، وكلفة الاشتراك (٢١ نوفمبر ٢٠٢٦) ═══
   قرارُ صاحب المنصّة: «نفّذ ١ و٢ و٣». */
describe('⑨ من خارج الأردن، وسجل معي، والاشتراك', () => {
  const form = read('src/pages/ai-jobs/RegisterForm.tsx')
  const step = read('src/pages/ai-jobs/PayStep.tsx')

  it('⚠️ «١» من اختار دولة غير الأردن والبطاقة مخفية يدعى إلى واتساب — برسالة فيها بلده ومرجعه', () => {
    expect(form).toMatch(/\{country !== 'JO' && !state\?\.card && <AbroadPay country=/)
    /* وفي خطوة الدفع فرعُ CliQ وحدَه — لا فرعُ البطاقة */
    const cliq = /\)\s*: \(\s*<>([\s\S]*?)<\/>\s*\)\}/.exec(step)?.[1] ?? ''
    expect(cliq).toMatch(/\{info\.abroad && <AbroadPay reference=\{info\.reference\} \/>\}/)
    expect(abroadPayMessage({ country: 'السعودية', reference: 'AB12CD34' })).toMatch(/من السعودية[\s\S]*AB12CD34/)
    expect(read('src/pages/ai-jobs/AbroadPay.tsx')).toMatch(/whatsappLink\(AI_JOBS\.whatsapp, abroadPayMessage/)
    expect(ABROAD_PAY_LINE).toMatch(/واتساب/)
  })

  it('⚠️ «٢» بعد الحجز «سجل معي» برابط الصفحة ومصدره share — لا لمن عاد يدفع من رابطه', () => {
    const text = shareInviteText('https://www.wajeezacademy.com')
    expect(text).toContain('https://www.wajeezacademy.com/ai-jobs?src=share')
    expect(text).toContain(AI_JOBS.headline)
    expect(readSource('?src=share', '', 'www.wajeezacademy.com')).toBe('share')
    expect((step.match(/<ShareInvite \/>/g) ?? []).length, 'المؤكد ومن رفع الحوالة ومن حجز الآن').toBe(3)
    expect(step).toMatch(/\{fresh && <ShareInvite \/>\}/)
    /* في شاشة «مقعدك مؤكد» وشاشة «وصلت صورة الحوالة» بعينهما */
    const block = (start: string) => { const i = step.indexOf(start); return step.slice(i, step.indexOf('\n  if (', i + 1)) }
    expect(block("if (info.status === 'confirmed')")).toMatch(/<ShareInvite \/>/)
    expect(block("if (info.hasProof && info.status === 'pending' && !again)")).toMatch(/<ShareInvite \/>/)
  })

  it('⚠️ «٣» كلفة الاشتراك تقال صراحة — وسؤال من هو خارج الأردن بعد «كيف أدفع؟»', () => {
    const sub = FAQS.find((f) => f.q.includes('اشتراكا مدفوعا'))
    expect(sub?.a).toMatch(/Pro/)
    expect(sub?.a).toMatch(/20\$/)
    expect(sub?.a).toMatch(/إلغاءها/)
    const off = faqsFor(false)
    expect(off[off.findIndex((f) => f.q === 'كيف أدفع؟') + 1]).toBe(ABROAD_FAQ)
    expect(off).not.toContain(CARD_FAQ)
    const on = faqsFor(true)
    expect(on[on.findIndex((f) => f.q === 'كيف أدفع؟') + 1]).toBe(CARD_FAQ)
    expect(on).not.toContain(ABROAD_FAQ)
  })
})

/* ═══ ⑧ بكسل Meta — في صفحة الدورة ورابط الدفع وحدهما (٢١ نوفمبر ٢٠٢٦) ═══ */
describe('⑧ بكسل Meta', () => {
  const csp = /Content-Security-Policy "([^"]+)"/.exec(read('deploy/Caddyfile'))?.[1] ?? ''
  const directive = (name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? ''

  it('⚠️ السياسة تسمح بسكربته وإرساله — وإلا رد صامتا', () => {
    expect(directive('script-src')).toContain('https://connect.facebook.net')
    expect(directive('img-src')).toContain('https://www.facebook.com')
    expect(directive('connect-src')).toContain('https://www.facebook.com')
  })

  it('⚠️ ولا يحمل في صفحات الأكاديمية — في صفحة الدورة ورابط الدفع وحدهما', () => {
    expect(read('index.html')).not.toMatch(/fbevents|1150707094391273/)
    const loaders = ['src/pages/ai-jobs/AiJobs.tsx', 'src/pages/ai-jobs/PayPage.tsx']
    for (const f of loaders) expect(read(f), f).toMatch(/loadMetaPixel\(\)/)
    expect(read('src/App.tsx')).not.toMatch(/meta-pixel/)
  })

  it('والحجز يرسل Lead، والإيصال AddPaymentInfo، والبطاقة InitiateCheckout، وواتساب Contact', () => {
    expect(read('src/pages/ai-jobs/RegisterForm.tsx')).toMatch(/trackPixel\('Lead'/)
    /* وبمعرّف حدث الخادم نفسِه — وإلّا عدّ Meta الحجزَ مرّتين (٣٠ نوفمبر ٢٠٢٦) */
    expect(read('src/pages/ai-jobs/RegisterForm.tsx'), 'Lead بلا معرف حدث الخادم').toMatch(/trackPixel\('Lead', \{[^}]*\}, \{ eventID: r\.leadEventId \}\)/)
    const step = read('src/pages/ai-jobs/PayStep.tsx')
    expect(step).toMatch(/trackPixel\('AddPaymentInfo'/)
    expect(step).toMatch(/trackPixel\('InitiateCheckout'/)
    expect(read('src/pages/ai-jobs/AiJobs.tsx')).toMatch(/trackPixel\('Contact'\)/)
  })

  it('⚠️ يحمل مرة واحدة ويهيأ بالمعرف — وبلا بكسل لا يكسر الحجز', async () => {
    const appended: { src?: string }[] = []
    const g = globalThis as unknown as { window?: unknown; document?: unknown }
    const prev = { window: g.window, document: g.document }
    g.window = {}
    g.document = { createElement: () => ({}), head: { appendChild: (el: { src?: string }) => appended.push(el) } }
    try {
      const { loadMetaPixel, trackPixel, META_PIXEL_ID } = await import('@/pages/ai-jobs/meta-pixel')
      trackPixel('Lead')
      loadMetaPixel()
      loadMetaPixel()
      trackPixel('Lead', { value: 20 })
      trackPixel('Lead', { value: 20 }, { eventID: 'ai-jobs-lead-x' })
      const fbq = (g.window as { fbq: { queue: unknown[][] } }).fbq
      expect(appended.map((e) => e.src)).toEqual(['https://connect.facebook.net/en_US/fbevents.js'])
      expect(fbq.queue).toEqual([
        ['init', META_PIXEL_ID], ['track', 'Lead', { value: 20 }],
        /* المعرّفُ رابعُ المعاملات كما يطلبه Meta، لا داخلَ القيم */
        ['track', 'Lead', { value: 20 }, { eventID: 'ai-jobs-lead-x' }],
      ])
    } finally {
      g.window = prev.window
      g.document = prev.document
    }
  })
})

/* ═══ ⑩ شخصان بسعر، وتسجيل الدورة، وكعكتا البكسل (٢١ نوفمبر ٢٠٢٦) ═══
   «نفّذ ٤ و٧ ولكن شخصين يكون السعر ٢٠ لأن السعر الأصلي ١٤ … ونفّذ ٨». */
describe('⑩ شخصان بسعر، والتسجيل، وكعكتا البكسل', () => {
  const form = read('src/pages/ai-jobs/RegisterForm.tsx')
  const page = read('src/pages/ai-jobs/AiJobs.tsx')

  it('⚠️ «٧» أُوقف مع السعر الجديد (٣ ديسمبر ٢٠٢٦) — يبقى سعره لمن حجز اثنين قبله، ولا تظهر خانته ولا ملاحظته', () => {
    expect(AI_JOBS.pairOpen).toBe(false)
    expect(AI_JOBS.pair.priceJod).toBe(20)
    expect(priceJodFor(true)).toBe(20)
    expect(priceJodFor(false)).toBe(AI_JOBS.priceJod)
    expect(form).toMatch(/\{AI_JOBS\.pairOpen && \(<>\s*<label className=\{`aij-pair\$\{withFriend/)
    expect(form).toMatch(/\{withFriend && \(\s*<div className="aij-friend">/)
    expect(form).toMatch(/\.\.\.\(withFriend \? \{ friend: \{/)
    expect(form).toMatch(/الدفع: \{amountJod\} دينار/)
    expect(FAQS.some((f) => f.q.includes('لشخصين')), 'سؤال السعر لشخصين').toBe(false)
    expect(page, 'ملاحظة سعر الاثنين').not.toMatch(/AI_JOBS\.pair\.priceJod/)
  })

  it('⚠️ «٨» التسجيل لمن لا يستطيع الحضور — في الأسئلة وتحت الشعب', () => {
    const rec = FAQS.find((f) => f.q.includes('تسجيل'))
    expect(rec?.a).toMatch(/يصلك تسجيل الدورة/)
    expect(form).toMatch(/لا تستطيع الحضور؟ احجز، ويصلك تسجيل الدورة/)
  })

  it('⚠️ «٤» كعكتا البكسل مع التسجيل — و_fbc تبنى من fbclid إن غابت', async () => {
    expect(form).toMatch(/meta: metaCookies\(\)/)
    const g = globalThis as unknown as { window?: unknown; document?: unknown }
    const prev = { window: g.window, document: g.document }
    g.document = { cookie: '_ga=x; _fbp=fb.1.1700000000000.99887766' }
    g.window = { location: { search: '?src=ig&fbclid=AbC123' } }
    try {
      const { metaCookies } = await import('@/pages/ai-jobs/meta-pixel')
      const c = metaCookies()
      expect(c.fbp).toBe('fb.1.1700000000000.99887766')
      expect(c.fbc).toMatch(/^fb\.1\.\d{13}\.AbC123$/)
      g.document = { cookie: '_fbc=fb.1.1700000000001.FromPixel' }
      expect(metaCookies()).toEqual({ fbc: 'fb.1.1700000000001.FromPixel' })
    } finally {
      g.window = prev.window
      g.document = prev.document
    }
  })
})

/* ═══ ⑪ بلا ١٠٠$ مشطوبة (٢٣ نوفمبر ٢٠٢٦) ═══
   قرارُ صاحب المنصّة: «take out from the landing page the 100 price» — وقبله: «الـ١٠٠ دولار واضحةٌ أنّها كذبة». فلا سعرَ
   مشطوبٌ ولا «وفّر» (فرقُه عن الـ١٠٠) في الصفحة، ولا «بدل ١٠٠$» في وصفها ولا رسالةِ المشاركة ولا بريدِ التذكير. وشارةُ
   بلاك فرايدي بقيت اسما، ونُزع منها «خصم ٨٠٪» و«الخصم حتى نفاد المقاعد»: «yes remove the discount» — ثمّ نُزع الاسمُ
   نفسُه (٣٠ نوفمبر ٢٠٢٦): «احذف بلاك فرايدي». */
describe('⑪ بلا 100$ مشطوبة ولا خصم', () => {
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

  it('⚠️ لا سعر مشطوب ولا «وفّر» في الصفحة — والسعر نفسه باق', () => {
    const page = code(read('src/pages/ai-jobs/AiJobs.tsx'))
    expect(page, 'سعر مشطوب').not.toMatch(/<s[\s>]/)
    expect(page, '«وفّر»').not.toMatch(/وفّر/)
    /* الخصمُ يُطلب على واتساب منذ ٣ ديسمبر ٢٠٢٦ (⑬) — فلا نسبةَ مئويّة، ولا «خصمَ» يُكتب إلا ما يطلبه صاحبه */
    expect(page, 'نسبة خصم').not.toMatch(/\d+%/)
    expect(page.replace(/إن طلبت خصما/g, ''), 'خصم معلن').not.toMatch(/خصم/)
    expect(page).toMatch(/className="aij-bar-price"><bdi dir="ltr">\{AI_JOBS\.priceUsd\}\$<\/bdi><\/span>/)
    expect(page).toMatch(/<b>\{AI_JOBS\.priceUsd\}\$<\/b>/)
    expect('listPriceUsd' in AI_JOBS, 'عاد «السعر قبل» إلى الثوابت').toBe(false)
  })

  it('⚠️ ولا «بلاك فرايدي» في أي ملف من الصفحة ولا أنماطها (٣٠ نوفمبر ٢٠٢٦)', () => {
    /* «احذف بلاك فرايدي» — والشارةُ كانت في الشيفرة وفي `content:` من الأنماط، فيُفحص الاثنان بلا تعليقاتهما */
    const files = readdirSync(join(process.cwd(), 'src/pages/ai-jobs')).filter((n) => /\.(tsx|ts|css)$/.test(n))
    expect(files).toContain('ai-jobs.css')
    for (const f of files) expect(code(read(`src/pages/ai-jobs/${f}`)), f).not.toMatch(/black\s*friday|بلاك\s*فرايدي/i)
  })

  it('⚠️ ولا «بدل 100$» في الوصف ولا رسالة المشاركة ولا بريد التذكير', () => {
    expect(AI_JOBS_SEO.description).not.toMatch(/بدل|100\$/)
    expect(AI_JOBS_SEO.description).toContain(`${AI_JOBS.priceUsd}$`)
    expect(shareInviteText('https://x.test')).not.toMatch(/بدل|100\$/)
    expect(code(read('server/services/private-course/reminder-mail.ts'))).not.toMatch(/<s[\s>]|listPrice/)
  })
})

/* ═══ ⑬ 150$ والخصمُ بالتواصل (٣ ديسمبر ٢٠٢٦) ═══
   قرارُ صاحب المنصّة: «اجعل السعر ١٥٠ دولار.. وامنحهم فرصة التواصل معي لمعرفة أحقّيّة الخصومات». فالسعرُ ١٥٠$ (١٠٦ دنانير)
   بلا «فقط»، وقرب كلّ سعرٍ سطرٌ يفتح واتساب برسالةٍ جاهزة ويُبلغ Meta بـ`Contact`. ومن حجز قبل القرار يبقى على ١٤ دينارا. */
describe('⑬ 150$ والخصم على واتساب', () => {
  const page = read('src/pages/ai-jobs/AiJobs.tsx')
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

  it('⚠️ السعر 150$ (106 دينار) — بلا «فقط» بعده في أي موضع', () => {
    expect(AI_JOBS.priceUsd).toBe(150)
    expect(AI_JOBS.priceJod).toBe(106)
    /* «فقط» تبقى في غير السعر («تركّز على المقابلات فقط») — فالفحصُ على مجاورتها للسعر */
    expect(code(page), '«فقط» بعد السعر').not.toMatch(/\{AI_JOBS\.price(?:Usd|Jod)\}[^{}\n]{0,40}فقط|فقط\s*<br \/>\s*=\s*\{AI_JOBS\.priceJod\}/)
    expect(AI_JOBS_SEO.description).toContain('150$ (106 دينار)')
  })

  it('⚠️ سطر الخصم قرب كل سعر — يفتح واتساب برسالة جاهزة ويبلغ Meta بـContact', () => {
    expect(page).toMatch(/function Discount[\s\S]*?whatsappLink\(AI_JOBS\.whatsapp, DISCOUNT_MESSAGE\)[\s\S]*?trackPixel\('Contact', \{ content_name: 'discount' \}\)[\s\S]*?\{DISCOUNT_LINE\}/)
    expect((code(page).match(/<Discount \/>/g) ?? []).length, 'مواضع السطر').toBeGreaterThanOrEqual(4)
    expect(FAQS.find((f) => f.q === 'هل يوجد خصم؟')?.a).toMatch(/واتساب/)
    expect(FAQS.find((f) => f.q === 'كيف أدفع؟')?.a).toContain(`${AI_JOBS.priceJod} دينار، أو ما نتفق عليه إن طلبت خصما`)
  })

  it('⚠️ من حجز قبل 3 ديسمبر يبقى على 14 دينارا (20$)، ومن بعده 106', () => {
    expect(PRICE_BEFORE).toMatchObject({ priceJod: 14, priceUsd: 20 })
    expect(singlePriceAt(new Date('2026-11-27T10:00:00.000Z'))).toEqual({ jod: 14, usd: 20 })
    expect(singlePriceAt(new Date('2026-12-02T23:59:59.000Z'))).toEqual({ jod: 14, usd: 20 })
    expect(singlePriceAt(new Date('2026-12-03T00:00:00.000Z'))).toEqual({ jod: 106, usd: 150 })
    expect(singlePriceAt(new Date('2026-12-20T10:00:00.000Z'))).toEqual({ jod: 106, usd: 150 })
  })
})

/* ═══ ⑫ «لست جاهزا الآن؟» — برومبتٌ مجّانيّ وتذكيران (٣٠ نوفمبر ٢٠٢٦) ═══
   «نفّذ ١ و٢». الصندوقُ تحت النموذج في قسم التسجيل، والبرومبتُ نصٌّ واحدٌ يقرؤه الصندوقُ والبريد،
   ومعاييرُه معاييرُ «كيف تختار الوظيفة المناسبة في الخليج» نفسُها. والطلبُ حدثٌ مخصّصٌ لا `Lead`. */
describe('⑫ لست جاهزا الآن', () => {
  it('⚠️ الصندوق تحت النموذج في قسم التسجيل — ويطلب البريد وحده بحقل الفخ', () => {
    const page = codeOf(read('src/pages/ai-jobs/AiJobs.tsx'))
    const register = page.slice(page.indexOf('id="register"'), page.indexOf('</section>', page.indexOf('id="register"')))
    expect(register, 'الصندوق خارج قسم التسجيل').toMatch(/<RegisterForm \/>\s*(\{\}\s*)?<RemindMe \/>/)
    const box = codeOf(read('src/pages/ai-jobs/RemindMe.tsx'))
    expect(box).toMatch(/\/remind-me`/)
    expect(box).toMatch(/website: hp\.value/)
    expect(box).toMatch(/\{hp\.field\}/)
    expect(box, 'يسأل عن غير البريد').not.toMatch(/fullName|phone/)
  })

  it('⚠️ والطلب حدث مخصص لا Lead — الإعلان يحسن على الحجز وحده', () => {
    const box = codeOf(read('src/pages/ai-jobs/RemindMe.tsx'))
    expect(box).toMatch(/trackCustomPixel\('PromptRequested'\)/)
    expect(box).not.toMatch(/trackPixel\(/)
  })

  it('والبرومبت يفحص بمعايير الصفحة نفسها، وفيه مكان الإعلان والسيرة', async () => {
    const { JOB_CHECK_PROMPT } = await import('@/application/private-course/job-check-prompt')
    const { TIPS } = await import('@/pages/ai-jobs/content')
    for (const word of ['الحزمة', 'تكلفة المعيشة', 'التأشيرة', 'التوطين', 'سمعة', 'الاحتيال']) expect(JOB_CHECK_PROMPT, word).toContain(word)
    expect(TIPS).toHaveLength(6)
    expect(JOB_CHECK_PROMPT).toMatch(/\[الصق الإعلان هنا\]/)
    expect(JOB_CHECK_PROMPT).toMatch(/\[الصق ملخص سيرتك هنا\]/)
  })
})
