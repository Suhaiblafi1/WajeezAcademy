/* ═══ «لست جاهزا الآن؟» — برومبتٌ مجّانيّ وتذكيران قبل الدورة (٣٠ نوفمبر ٢٠٢٦) ═══

   قرارُ صاحب المنصّة (اقتراحُ «١»): «نفّذ ١ و٢». تحت النموذج، لمن لم يحجز: يكتب بريده فيرى البرومبتَ هنا فورا بزرّ
   نسخ، ويصله في بريده، ثمّ تذكيران قبل الدورة (`server/services/private-course/remind-me.service.ts`). والوعدُ مكتوبٌ
   كما يقع: البرومبتُ وتذكيران لا غير، ورابطُ إيقافٍ في كلّ رسالة. */

import { useState, type FormEvent } from 'react'
import { ApiError, apiPost } from '@/services/api'
import { AI_JOBS } from '@/application/private-course/ai-jobs'
import { JOB_CHECK_PROMPT, JOB_CHECK_PROMPT_STEPS } from '@/application/private-course/job-check-prompt'
import { storedSource } from '@/application/private-course/source'
import { useHoneypot } from '@/components/HoneypotField'
import { useCourseState } from './course-state'
import { trackCustomPixel } from './meta-pixel'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function CopyPrompt() {
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(JOB_CHECK_PROMPT)
      setDone(true)
      setTimeout(() => setDone(false), 2000)
    } catch {
      /* متصفّحٌ بلا حافظة — النصُّ أمامه يحدّده وينسخه */
    }
  }
  return (
    <button type="button" className={`aij-copy${done ? ' done' : ''}`} onClick={() => void copy()} aria-live="polite">
      {done ? 'نسخ ✓' : 'انسخ البرومبت'}
    </button>
  )
}

export default function RemindMe() {
  const open = useCourseState()?.open ?? true
  const hp = useHoneypot()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState<{ mailed: boolean } | null>(null)

  /* التسجيلُ مغلق — فلا تذكيرَ بدورةٍ لا يُحجز فيها */
  if (!open) return null

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setError('')
    if (!EMAIL.test(email.trim())) {
      setError('اكتب بريدك الإلكتروني')
      document.getElementById('aij-remind-email')?.focus()
      return
    }
    setSending(true)
    try {
      const r = await apiPost<{ ok: boolean; mailed: boolean }>(`/api/v1/public/private-courses/${AI_JOBS.slug}/remind-me`, {
        email: email.trim(), source: storedSource() ?? undefined, website: hp.value,
      })
      /* حدثٌ مخصّصٌ لا `Lead`: الإعلانُ يُحسَّن على الحجز، وهذا جمهورٌ يُعاد استهدافُه */
      trackCustomPixel('PromptRequested')
      setDone({ mailed: r.mailed })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر الإرسال — تأكد من الاتصال وأعد المحاولة')
    } finally {
      setSending(false)
    }
  }

  if (done) {
    return (
      <div className="aij-box aij-remind" aria-live="polite">
        <h3>برومبت فحص الوظيفة</h3>
        <p className="aij-remind-lead">{done.mailed ? 'هذا هو، وأرسلنا نسخة إلى بريدك.' : 'هذا هو. انسخه واحفظه عندك.'}</p>
        <pre className="aij-prompt" dir="rtl">{JOB_CHECK_PROMPT}</pre>
        <div className="aij-remind-row"><CopyPrompt /></div>
        <ol className="aij-howto">
          {JOB_CHECK_PROMPT_STEPS.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <p className="aij-remind-lead">وفي الدورة نبني مساعدا يفعل هذا لكل وظيفة، ويقدّم عنك.</p>
        <a href="#register" className="aij-cta">جاهز الآن؟ احجز مقعدك</a>
      </div>
    )
  }

  return (
    <form className="aij-box aij-remind" onSubmit={(e) => void submit(e)} noValidate>
      <h3>لست جاهزا الآن؟</h3>
      <p className="aij-remind-lead">خذ «برومبت فحص الوظيفة» مجانا: يفحص لك أي إعلان قبل أن تقدّم. ونذكّرك قبل الدورة بأسبوع وبيومين.</p>
      <label className="aij-label" htmlFor="aij-remind-email">بريدك الإلكتروني</label>
      <div className="aij-remind-row">
        <input id="aij-remind-email" className="aij-input" type="email" dir="ltr" autoComplete="email" inputMode="email"
          value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? 'aij-remind-err' : undefined} />
        <button type="submit" className="aij-cta" disabled={sending}>{sending ? 'جار الإرسال…' : 'أرسل لي البرومبت'}</button>
      </div>
      {error && <p id="aij-remind-err" className="aij-err">{error}</p>}
      {hp.field}
      <p className="aij-small aij-hint">البرومبت وتذكيران فقط. وفي كل رسالة رابط لإيقاف التذكير.</p>
    </form>
  )
}
