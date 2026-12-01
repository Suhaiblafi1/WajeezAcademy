/* مسارات بوابة المتعلم وبوابة المدرب التشغيلية والتحقق العام من الشهادات.
   القاعدة الذهبية: المتعلم لا يرى محتوى شعبة غير مسجل فيها،
   والمدرب لا يرى شعبا ولا تسليمات خارج شعبه.
   مفاتيح التخزين لا تكشف أبدا — تُحوَّل إلى روابط قراءة موقعة قصيرة العمر. */

import { CodeAttemptGuard } from '../../services/commerce/code-attempts'
import type { FastifyInstance } from 'fastify'
import { TrainerDepartureService } from '../../services/trainer-departure.service'
import { LEARNER_CHOICES } from '../../../src/application/trainer/departure-rules'
import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'
import { CohortService } from '../../services/cohort.service'
import { CohortCopyService } from '../../services/cohort-copy.service'
import { EnrollmentService } from '../../services/enrollment.service'
import { AssessmentService } from '../../services/assessment.service'
import { ProgressService } from '../../services/progress.service'
import { CertificateService } from '../../services/certificate.service'
import { EndorsementService } from '../../services/endorsement.service'
import { LearnerRequestService, LEARNER_REQUEST_KINDS } from '../../services/learner-request.service'
import { SkillGrowthService } from '../../services/skill-growth.service'
import { RetrievalService } from '../../services/retrieval.service'
import { ScenarioService } from '../../services/scenario.service'
import { MAX_BODY_CHARS } from '../../services/module-authoring.service'
import { PlanEditService } from '../../services/plan-edit.service'
import { MOVE_WHY_MAX } from '../../../src/application/learning/session-move'
import { TermClashService } from '../../services/term-clash.service'
import { DeadlinesService } from '../../services/deadlines.service'
import { CohortMessageService } from '../../services/cohort-message.service'
import { CohortMoveService } from '../../services/cohort-move.service'
import { CohortPostponeService } from '../../services/cohort-postpone.service'
import { FutureCohortCancelService } from '../../services/future-cohort-cancel.service'
import { FUTURE_CANCEL_REASON_MAX } from '../../../src/application/trainer/future-cohort-cancel'
import { TRAINING_SEASON_VALUES } from '../../../src/application/trainer/application-options'
import { CohortPlanService, TRAINER_EDITABLE_COHORT_FIELDS } from '../../services/cohort-plan.service'
import { PLAN_MAX, PLAN_TITLE_MIN } from '../../../src/application/trainer/plan-limits'
import { ReferralService } from '../../services/referral.service'
import { TrainerDiscountService } from '../../services/trainer-discount.service'
import { TrainerCodeService } from '../../services/trainer-code.service'
import { TrainerShareCodeService } from '../../services/trainer-share-code.service'
import { PREVIEW_MAX_BYTES } from '../../services/link-preview'
import { MAX_TRAINER_CODE_AMOUNT, MAX_TRAINER_CODE_PERCENT, MAX_TRAINER_CODE_USES, MIN_TRAINER_CODE_PERCENT } from '../../../src/application/trainer/trainer-code'
import { RESOURCE_KINDS, RESOURCE_CATEGORIES } from '../../../src/application/trainer/plan-overlay'
import { SHORT_SESSION_AR, sessionTooShort } from '../../../src/application/trainer/session-length'
import { AuthError } from '../../services/auth.service'
import { assertSafeKey, getObject, getObjectMeta } from '../../services/object-store'
import { submissionFileInline } from '../../../src/application/learning/submission-file'
import { requireAuth, requirePermission } from '../auth-plugin'
import { SESSION_AXES_MAX, WORKBOOK_WHERE_MAX } from '../../../src/application/trainer/axis-timeline'
import { COHORT_LEVELS } from '../../../src/application/trainer/cohort-level'
import { AUDIENCE_GOALS, AUDIENCE_STAGES, MAX_AUDIENCE_GOALS, MAX_AUDIENCE_STAGES } from '../../../src/application/trainer/cohort-audience'
import { WORKBOOK_MODES } from '../../../src/application/trainer/cohort-workbooks'

/** محاورُ اللقاء: محورٌ أو أكثر بلا تكرار — وسقفُ «محورٍ أو محورين» نُسخ (٤ أكتوبر
    ٢٠٢٦). والحدُّ هنا حجمُ المدخل وحدَه (ما تحمله الخطّةُ من محاور)، أمّا الحدُّ
    الذي سمّاه صاحبُ المنصّة — اللقاءُ في وقت محاوره — فيُفحص في الخدمة بخطّة الشعبة
    (`assertAxesInTime`)، لأنّ الوقتَ في الخطّة لا في الطلب. */
const axesArray = z.array(z.string().trim().min(1).max(64))
  .max(SESSION_AXES_MAX, `اللقاء يربط بـ${SESSION_AXES_MAX} محورا على الأكثر`)
const uniqueAxes = (ids: string[]) => new Set(ids).size === ids.length
/* ملفُّ التسليم كما يصفه المتعلّم قبل رفعه — والنوعُ يُقرَّر في الخادم من الامتداد */
const SUBMISSION_FILE_BODY = z.object({
  originalName: z.string().trim().min(1).max(400), mime: z.string().max(200).optional(), sizeBytes: z.number().int().positive(),
})
const sessionAxesSchema = axesArray.refine(uniqueAxes, 'محور مكرّر في اللقاء نفسه')
/* والربطُ بعد الإنشاء لا يترك اللقاءَ بلا محور: الإنشاءُ القديمُ يأتي بلا
   محاور (جدولةُ ما قبل المواعيد)، أمّا من ربط فقد اختار — ومحوُ الربط كلِّه
   يُعيد لقاءً لا يُعرف ما شرح. */
const sessionAxesRequired = axesArray
  .min(1, 'اختر محورا واحدا على الأقلّ — لكلّ لقاء محوره أو محاوره')
  .refine(uniqueAxes, 'محور مكرّر في اللقاء نفسه')

/* يحوّل محتوى شعبة خاما إلى نسخة آمنة للعرض: روابط موقعة بدل مفاتيح التخزين */
function signCohortContent<T extends {
  sessions: { zoom: { passcodeEnc: string | null } | null; recordings: { storageKey: string | null }[] }[]
  materials: { storageKey: string | null }[]
}>(cohort: T, cohorts: CohortService, opts: { revealPasscode: boolean }) {
  const sign = (key: string | null) => (key ? cohorts.signedReadUrl(key) : null)
  return {
    ...cohort,
    sessions: cohort.sessions.map((s) => ({
      ...s,
      zoom: s.zoom
        ? {
            id: (s.zoom as { id?: string }).id,
            provider: (s.zoom as { provider?: string }).provider,
            joinUrl: (s.zoom as { joinUrl?: string }).joinUrl,
            learnerUrl: (s.zoom as { learnerUrl?: string | null }).learnerUrl ?? null,
            meetingId: (s.zoom as { meetingId?: string | null }).meetingId ?? null,
            passcode: opts.revealPasscode ? s.zoom.passcodeEnc : null,
            /* ═══ وما تكتبه زووم ولا يراه أحد ═══

               `actualStartAt` و`durationMin` و`participantCount` تُملأ من
               أحداثِ زووم منذ زمن — «ما وقع فعلا — يملؤه webhook لا يدٌ».
               ثمّ يُسقطها هذا الإسقاطُ فلا تبلغ شاشةً واحدة: فالمدرّبُ يرى
               موعدَه **المجدوَل** ولا يعرف أنعقد أصلا ولا كم دام ولا كم حضر.

               و`syncError` أسوأُ: كُتب في الخدمة أنّه «يُكتب في `syncError`
               فيُقرأ في الشاشة» — ولا شاشةَ تقرؤه. فمزامنةُ حضورٍ تسقط،
               ويبقى المدرّبُ ينتظر أسماءً لا تأتي ولا يعرف أنّها لن تأتي. */
            actualStartAt: (s.zoom as { actualStartAt?: Date | null }).actualStartAt ?? null,
            durationMin: (s.zoom as { durationMin?: number | null }).durationMin ?? null,
            participantCount: (s.zoom as { participantCount?: number | null }).participantCount ?? null,
            syncState: (s.zoom as { syncState?: string | null }).syncState ?? null,
            syncError: (s.zoom as { syncError?: string | null }).syncError ?? null,
          }
        : null,
      recordings: s.recordings.map((r) => ({
        externalUrl: (r as { externalUrl?: string | null }).externalUrl ?? null,
        ...r,
        readUrl: sign(r.storageKey),
        storageKey: undefined,
      })),
    })),
    materials: cohort.materials.map((m) => ({
      ...m,
      readUrl: sign(m.storageKey),
      storageKey: undefined,
    })),
  }
}


/* ═══ مرفقُ المهمّة — رابطٌ، أو ملفٌّ مرفوع (٣٠ سبتمبر ٢٠٢٦) ═══

   قرارُ صاحب المنصّة: «عندما يختار ملفّا لا تظهر خانةُ رفع الملف… يجب بعد أن
   يختار ملفّا أو فيديو يظهر له ما يوازيه». فالمرفقُ رابطٌ يبدأ بـhttp(s)، أو
   مفتاحُ ملفٍّ رفعه المدرّبُ إلى مخزن الشعبة — واحدٌ منهما لا كلاهما ولا
   لا شيء. وقراءةُ الملفّ تمرّ بحارس `cohort-file.service.ts`. */
const TASK_ATTACHMENTS = z.array(z.object({
  title: z.string().min(2).max(200),
  url: z.string().max(500).nullish(),
  kind: z.enum(RESOURCE_KINDS).nullish(),
  bodyFileKey: z.string().trim().max(120).nullish(),
  bodyFileName: z.string().trim().max(200).nullish(),
  bodyFileMime: z.string().trim().max(120).nullish(),
}).refine(
  (a) => Boolean((a.bodyFileKey ?? '').trim()) !== /^https?:\/\/\S+$/.test((a.url ?? '').trim()),
  { message: 'المرفق رابط يبدأ بـ https:// أو ملفّ مرفوع — واحد منهما' },
/* والمرفوعُ يُحفظ برابطٍ فارغ — `TypedLink.url` نصٌّ دائما */
).transform((a) => ({ ...a, url: (a.url ?? '').trim() }))).max(10)

export function registerLearningPortalRoutes(app: FastifyInstance, prisma: PrismaClient) {
  const departures = new TrainerDepartureService(prisma)
  const cohorts = new CohortService(prisma)
  const enrollments = new EnrollmentService(prisma)
  const messages = new CohortMessageService(prisma)
  const moves = new CohortMoveService(prisma)
  const postpones = new CohortPostponeService(prisma)
  const futureCancel = new FutureCohortCancelService(prisma)
  const assessments = new AssessmentService(prisma)
  const progress = new ProgressService(prisma)
  const certificates = new CertificateService(prisma)
  const endorsements = new EndorsementService(prisma)
  const learnerRequests = new LearnerRequestService(prisma)
  const skillGrowth = new SkillGrowthService(prisma)
  const retrieval = new RetrievalService(prisma)
  const scenarios = new ScenarioService(prisma)
  const deadlines = new DeadlinesService(prisma)

  /* ══════════ بوابة المتعلم ══════════ */

  app.get('/api/learner/my-learning', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'تسجيلاتي — الشعب والتقدم والشهادات' },
  }, async (req) => {
    const rows = await enrollments.myEnrollments(req.auth!.userId)
    /* لا مفاتيح تخزين في قائمة النظرة العامة */
    return rows.map((r) => ({ ...r, cohort: { ...r.cohort } }))
  })

  /* لقاءاتي الآتية — يُقابَل بها ما يختاره من شعبٍ قبل أن يدفع (`cohort-overlap.ts`) */
  app.get('/api/learner/my-sessions', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'لقاءات شعبي الآتية — ليقال لي إن اخترت شعبة تتعارض معها' },
  }, async (req) => ({ cohorts: await enrollments.myUpcomingSessions(req.auth!.userId) }))

  /* مواعيدي — والبياناتُ موجودةٌ منذ زمنٍ ولا شاشةَ تجمعها بالوقت:
     من له ثلاثةُ تسجيلاتٍ يفتح كلَّ واحدٍ على حدةٍ ليرى واجباته. */
  app.get('/api/learner/deadlines', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'مواعيدي النهائيّة — تسليمات بموعد لم تسلّم بعد' },
  }, async (req) => deadlines.forLearner(req.auth!.userId))

  app.get('/api/learner/artifacts', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'نواتجي — ما سلّمته عبر تسجيلاتي كلها، بحالته واعتماده' },
  }, async (req) => enrollments.myArtifacts(req.auth!.userId))

  app.get('/api/learner/enrollments/:id', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'محتوى شعبتي — جلسات وروابط Zoom وتسجيلات ومواد بروابط موقعة وحضوري وتقدمي' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const view = await enrollments.learnerCohortView(id)
    if (view.userId !== req.auth!.userId) {
      throw new AuthError('forbidden', 'هذا التسجيل ليس لك', 403)
    }
    if (view.status === 'dropped' || view.status === 'waitlisted') {
      throw new AuthError('not_enrolled', 'لا تملك وصولا لهذا المحتوى — تسجيلك منسحب أو في قائمة الانتظار', 403)
    }
    /* المتعلم المسجل يرى رمز المرور — يحتاجه للدخول؛ غير المسجل لا يصل هنا أصلا */
    return { ...view, cohort: signCohortContent(view.cohort, cohorts, { revealPasscode: true }) }
  })

  /* تذكرةُ فتحِ الجلسة داخلَ الموقع.

     `learner.portal` تفتح البابَ، والخدمةُ تقرّر الدور: مدرّبُ الشعبة مضيف
     ومتعلّمُها المسجَّل مشارك، ومن سواهما يُردّ ٤٠٣. ولا يُقبل دورٌ من الجسم.

     وهي POST لا GET بقصد: التوقيعُ سرٌّ قصيرُ العمر، وGET يستقرّ في سجلّات
     الوسطاء وتاريخِ المتصفّح. */
  app.post('/api/learner/sessions/:sessionId/meeting-ticket', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'تذكرة Meeting SDK لفتح جلسة شعبتي داخل الموقع' },
  }, async (req) => {
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.params)
    return cohorts.meetingSdkTicket(req.auth!.userId, sessionId)
  })

  /* تبديلُ الشعبة قبل أن تبدأ.

     قرارُ صاحب المنصّة: «لا يحقّ له تغيير مساره بعد الدفع. فقط التنقّل بين
     الشعب ما دامت لم تبدأ بالفعل». والقيدان يُطبَّقان في الخدمة:
     الدورةُ نفسُها (فلا يصير التبديلُ بابا خلفيّا لتغيير المسار)، وقبل
     البدء (وقبل أيّ أثرٍ في الشعبة المغادَرة). */
  app.post('/api/learner/enrollments/:id/switch-cohort', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'تبديل شعبتي إلى شعبة أخرى من الدورة نفسها لم تبدأ بعد' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({ cohortId: z.string().uuid() }).parse(req.body)
    return enrollments.switchCohort(req.auth!.userId, id, body.cohortId)
  })

  /* ═══ الاختيارُ لصاحبه حين رحل مدرّبُه (ن-١٠) ═══

     «لا المنصّةُ تختار نيابةً عنه، ولا رصيدٌ يُفرَض على من أراد مالَه». فهذا
     بابُه هو: يقرأ ما عُرض عليه، ويختار. والإدارةُ تعرض ولا تختار — ولذلك
     البابُ هنا في بوّابته لا هناك. */
  app.get('/api/learner/departure-choices', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'ما عرض عليّ من اختيار بعد رحيل مدرّبي (ن-١٠)' },
  }, async (req) => departures.myOpenChoices(req.auth!.userId))

  app.post('/api/learner/departure-choices/:caseId', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'أختار: ردّ ما تبقّى أو رصيد باسمي' },
  }, async (req) => {
    const { caseId } = z.object({ caseId: z.string().uuid() }).parse(req.params)
    const body = z.object({ choice: z.enum(LEARNER_CHOICES) }).parse(req.body)
    return departures.chooseAsLearner(req.auth!.userId, caseId, body.choice)
  })

  app.post('/api/learner/assessments/:id/submissions', {
    preHandler: requirePermission('learner.submit'),
    schema: { tags: ['learner-portal'], summary: 'تسليم واجب — نص أو ملف خاص حتى 100MB' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      textAnswer: z.string().max(20000).optional(),
      file: SUBMISSION_FILE_BODY.optional(),
    }).parse(req.body)
    return reply.status(201).send(await assessments.submitAssignment(req.auth!.userId, id, body))
  })

  app.post('/api/learner/assessments/:id/resubmit', {
    preHandler: requirePermission('learner.submit'),
    schema: { tags: ['learner-portal'], summary: 'إعادة تسليم — بعد طلب المدرب فقط' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      textAnswer: z.string().max(20000).optional(),
      file: SUBMISSION_FILE_BODY.optional(),
    }).parse(req.body)
    return reply.status(201).send(await assessments.resubmit(req.auth!.userId, id, body))
  })

  /* رفعٌ انقطع — يُطلب له رابطٌ جديدٌ على التسليم نفسِه، لصاحبه وحدَه */
  app.post('/api/learner/submissions/:id/file', {
    preHandler: requirePermission('learner.submit'),
    schema: { tags: ['learner-portal'], summary: 'رابط رفع جديد لملفّ تسليم لم يصل كاملا' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return assessments.renewSubmissionUpload(req.auth!.userId, id, SUBMISSION_FILE_BODY.parse(req.body))
  })

  app.post('/api/learner/assessments/:id/attempts', {
    preHandler: requirePermission('learner.submit'),
    schema: { tags: ['learner-portal'], summary: 'محاولة تقييم — إجابات على بنود الاختبار' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      responses: z.array(z.object({ itemId: z.string().uuid(), answer: z.unknown() })).min(1),
    }).parse(req.body)
    return reply.status(201).send(await assessments.submitAttempt(req.auth!.userId, id, body.responses))
  })

  /* ── القياس البعديّ للمهارة بعد إتمام الدورة (ح-٧) ── */

  app.get('/api/learner/enrollments/:id/skill-remeasure', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'أهلية القياس البعديّ واستمارته — مهارات الدورة ومستوياتي قبلها' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return skillGrowth.eligibility(req.auth!.userId, id)
  })

  app.post('/api/learner/enrollments/:id/skill-remeasure', {
    preHandler: requirePermission('learner.submit'),
    schema: { tags: ['learner-portal'], summary: 'تسجيل القياس البعديّ — مرة واحدة، بعد إتمام حقيقي، على مهارات الدورة فقط' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      /* السلّم يُتحقق في الوحدة النقية المشتركة، فلا يتباعد حدّ الخادم عن حدّ الشاشة */
      levels: z.record(z.string().min(1).max(120), z.number()).refine((r) => Object.keys(r).length > 0, 'لا إجابات في القياس'),
    }).parse(req.body)
    return reply.status(201).send(await skillGrowth.submit(req.auth!.userId, id, body.levels))
  })

  app.get('/api/learner/skill-growth', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'نموي المقيس — سجلات القياس البعديّ ودعوات القياس المستحقة' },
  }, async (req) => {
    const [growth, invites] = await Promise.all([
      skillGrowth.myGrowth(req.auth!.userId),
      skillGrowth.pendingInvites(req.auth!.userId),
    ])
    return { ...growth, invites }
  })

  /* ── الاسترجاع المتباعد (ح-٤) ── */

  app.get('/api/learner/retrieval', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'بطاقات الاسترجاع — البيانات خاما، والاشتقاق في العميل بوحدة نقية' },
  }, async (req) => ({ cards: await retrieval.myCards(req.auth!.userId) }))

  app.post('/api/learner/retrieval/modules/:moduleId', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'فتح بطاقات وحدة بعد إتمام تمرينها — لا يعاد جدولة الموجود' },
  }, async (req, reply) => {
    const { moduleId } = z.object({ moduleId: z.string().min(3).max(80) }).parse(req.params)
    return reply.status(201).send(await retrieval.openCards(req.auth!.userId, moduleId))
  })

  app.post('/api/learner/retrieval/answer', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'تسجيل نتيجة استرجاع — الصحيح يتقدم خطوة والخطأ يعيد إلى أول السلّم' },
  }, async (req) => {
    const body = z.object({
      moduleId: z.string().min(3).max(80),
      checkIndex: z.number().int().min(0).max(20),
      correct: z.boolean(),
    }).parse(req.body)
    return retrieval.answer(req.auth!.userId, body.moduleId, body.checkIndex, body.correct)
  })

  /* ── سيناريو القرار المتفرّع (ح-٥) ── */

  app.get('/api/learner/scenarios/:moduleId/runs', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'جولاتي في سيناريو وحدة — مساري السابق وتأملي' },
  }, async (req) => {
    const { moduleId } = z.object({ moduleId: z.string().min(3).max(80) }).parse(req.params)
    return { runs: await scenarios.myRuns(req.auth!.userId, moduleId) }
  })

  app.post('/api/learner/scenarios/:moduleId/runs', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'حفظ جولة مكتملة — المسار يتحقّق على السيناريو المنشور' },
  }, async (req, reply) => {
    const { moduleId } = z.object({ moduleId: z.string().min(3).max(80) }).parse(req.params)
    const body = z.object({
      path: z.array(z.object({
        node: z.string().min(1).max(200),
        optionIndex: z.number().int().min(0).max(9),
      })).min(1).max(24),
      reflectionAr: z.string().max(4_000).optional(),
    }).parse(req.body)
    return reply.status(201).send(
      await scenarios.saveRun(req.auth!.userId, moduleId, body.path, body.reflectionAr ?? null),
    )
  })

  app.post('/api/learner/scenario-runs/:id/reflection', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'كتابة التأمل على جولة محفوظة' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({ reflectionAr: z.string().max(4_000) }).parse(req.body)
    return scenarios.setReflection(req.auth!.userId, id, body.reflectionAr)
  })

  app.get('/api/learner/certificates', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'شهاداتي — أرقام التحقق وحالاتها' },
  }, async (req) => certificates.myCertificates(req.auth!.userId))

  /* ══════════ طلباتُ آخر الرحلة — شهادةٌ أو توصية ══════════

     الشهادةُ تبقى بيد الإدارة: وثيقةٌ تُنسب إلى الأكاديميّة وتُتحقَّق علنا
     برقمها، فلا تُسكّها ضغطةٌ من صاحبها. وهذه المساراتُ بابُ الطلب وقراءةُ
     حالته — والأهليّةُ تُقرأ قبل الضغط لا بعده، فلا زرَّ يَعِد بما يُرفض. */

  app.get('/api/learner/requests', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'طلباتي — شهادة دورة أو مسار أو توصية، بحالتها' },
  }, async (req) => learnerRequests.mine(req.auth!.userId))

  app.get('/api/learner/enrollments/:id/certificate-eligibility', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'أهليّة شهادة الدورة — وأسباب المنع بالنصّ' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return learnerRequests.courseEligibility(req.auth!.userId, id)
  })

  app.get('/api/learner/pathways/:pathwayId/completion', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'إنجاز المسار كاملا — كم دورة أنجز من كم' },
  }, async (req) => {
    const { pathwayId } = z.object({ pathwayId: z.string().min(3).max(64) }).parse(req.params)
    return learnerRequests.pathwayEligibility(req.auth!.userId, pathwayId)
  })

  app.post('/api/learner/requests', {
    preHandler: requirePermission('learner.portal'),
    schema: { tags: ['learner-portal'], summary: 'طلب شهادة دورة أو شهادة مسار كاملا أو توصية' },
  }, async (req) => {
    const body = z.object({
      kind: z.enum(LEARNER_REQUEST_KINDS),
      enrollmentId: z.string().uuid().optional(),
      pathwayId: z.string().min(3).max(64).optional(),
      audienceAr: z.string().max(300).optional(),
      noteAr: z.string().max(2_000).optional(),
    }).parse(req.body)
    return learnerRequests.create(req.auth!.userId, body)
  })

  /* ══════════ بوابة المدرب التشغيلية — شعبه فقط ══════════ */

  /* ═══ ورشةُ الشعبة — ملكُ مدرّبها ═══

     قرارُ صاحب المنصّة (٨ سبتمبر ٢٠٢٦): يعدّل كلَّ شيءٍ عدا السعر، ويقول
     «أوافق» ويرسلها، فيعتمدها الأكاديميُّ أو الأعلى. الخدمةُ في
     `cohort-plan.service.ts`، وهذه أبوابُها. */
  const plans = new CohortPlanService(prisma)
  const referrals = new ReferralService(prisma)

  app.get('/api/trainer/cohorts/:id/referral-link', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'رابط دعوتي لهذه الشعبة — ينشأ مرّة ويبقى' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return referrals.linkFor(req.auth!.userId, id)
  })
  /* رابطُه الواسعُ وأثرُه — نداءٌ واحدٌ للوحة: الرابطُ وكم سجّل منه.
     وهما معا لأنّ الرابطَ بلا رقمٍ دعوةٌ لا يُعرف أنفعت، والرقمُ بلا رابطٍ
     خبرٌ لا يُعمل به. */
  /* روابطُ شعبي المفتوحة — تُقرأ في «دعوتي» دفعةً واحدة (١٥ سبتمبر ٢٠٢٦) */
  app.get('/api/trainer/me/referral-links', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'رابط دعوتي لكلّ شعبة مفتوحة أدرّبها' },
  }, async (req) => referrals.cohortLinksFor(req.auth!.userId))

  app.get('/api/trainer/me/referral', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'رابطي العامّ على كامل ما أدرّب، ومن سجّل عبره' },
  }, async (req) => {
    const [link, reach] = await Promise.all([
      referrals.wideLinkFor(req.auth!.userId),
      referrals.reachOf(req.auth!.userId),
    ])
    return { ...link, ...reach }
  })

  /* «شارك دوراتك»: كودُنا ٣٠٪ على دوراته (يُنشأ أوّلَ مرّة)، ووجهُه وأكوادُه — لما يُصمَّم ويُنشر (`share-kit.ts`) */
  app.get('/api/trainer/me/share-kit', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'كود الأكاديمية على دوراتي، وما يصمم منه منشوري' },
  }, async (req) => new TrainerShareCodeService(prisma).kit(req.auth!.userId))

  /* ومعاينةُ رابطٍ من روابطه حين يُلصق في واتساب وفيسبوك: صورتُه كما رسمتها صفحتُه (`link-preview.ts`) */
  app.put('/api/trainer/me/share-kit/preview/:code', {
    preHandler: requirePermission('trainer.cohort.plan'),
    bodyLimit: PREVIEW_MAX_BYTES,
    schema: { tags: ['trainer-ops'], summary: 'صورة معاينة رابطي القصير — JPEG 1200×630' },
  }, async (req) => {
    const { code } = z.object({ code: z.string().min(1).max(32) }).parse(req.params)
    const { sig } = z.object({ sig: z.string().min(1).max(64) }).parse(req.query)
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    await new TrainerShareCodeService(prisma).savePreview(req.auth!.userId, code, body, sig)
    return { ok: true }
  })

  /* ═══ أكوادُه — تُصدَر من «دعوتي» وتُحسم من «مستحقّاتي» (٢٧ سبتمبر ٢٠٢٦) ═══

     قرارُ صاحب المنصّة: «اصدار كود وليس خصم مباشر، والخصم يكون نسبة وليس
     رقما» — وسقفُه ٣٠٪ على دوراته وحدَها. والقواعدُ في
     `src/application/trainer/trainer-code.ts`، والخدمةُ في
     `trainer-code.service.ts`، وهذه أبوابُها.

     وبوّابتُها `trainer.cohort.plan` كأخواتها في الصفحة نفسِها: صفحةٌ واحدةٌ
     بصلاحيّتين تنكسر نصفَها لمن يملك إحداهما. */
  const trainerCodes = new TrainerCodeService(prisma)

  app.get('/api/trainer/me/codes', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'أكوادي، وما استعمل منها وما حسم، وقبولي البند 4-10' },
  }, async (req) => trainerCodes.listFor(req.auth!.userId))

  app.post('/api/trainer/me/codes', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'أصدر كود خصم بنسبة أو بمبلغ على دوراتي، يحسم ما يمنحه من مستحقّاتي' },
  }, async (req, reply) => {
    const body = z.object({
      /* نسبةٌ **أو** مبلغ (١ أكتوبر ٢٠٢٦) — والحدّان من القواعد نفسِها التي
         يقيّدها قيدُ القاعدة، و«أحدُهما لا كلاهما» يقوله `codeBlockerAr` بجملته */
      percentOff: z.number().int().min(MIN_TRAINER_CODE_PERCENT).max(MAX_TRAINER_CODE_PERCENT).nullish(),
      amountOff: z.number().min(1).max(MAX_TRAINER_CODE_AMOUNT).nullish(),
      labelAr: z.string().min(2).max(100),
      maxUses: z.number().int().min(1).max(MAX_TRAINER_CODE_USES).optional(),
      expiresAt: z.coerce.date().optional(),
    }).parse(req.body)
    const out = await trainerCodes.create(req.auth!.userId, body)
    return reply.code(201).send(out)
  })

  app.post('/api/trainer/me/codes/terms/accept', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'أقبل البند 4-10 بصيغته الجديدة — مرّة واحدة' },
  }, async (req) => trainerCodes.acceptTerms(req.auth!.userId, req.ip))

  for (const [verb, summary] of [
    ['pause', 'أوقف كودا — لا يستعمل حتّى أستأنفه'],
    ['resume', 'استأنف كودا أوقفته'],
    ['revoke', 'ألغ كودا — نهائيّا'],
  ] as const) {
    app.post(`/api/trainer/me/codes/:id/${verb}`, {
      preHandler: requirePermission('trainer.cohort.plan'),
      schema: { tags: ['trainer-ops'], summary },
    }, async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
      return trainerCodes[verb](req.auth!.userId, id)
    })
  }

  /* ═══ وخصومُه القديمةُ بالمبلغ — تُقرأ وتُلغى، ولا يُصدَر جديدٌ منها ═══

     ما أصدره قبل الكود يبقى على شروطه حتّى يُستعمل أو ينتهي أو يُلغى (ذيلُ البند
     4-10 بصيغته الجديدة). فبابا القراءة والإلغاء باقيان، وبابُ الإصدار أُغلق. */
  const trainerDiscounts = new TrainerDiscountService(prisma)

  app.get('/api/trainer/me/discounts', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'خصومي القديمة بالمبلغ — ما بقي منها وما حسم' },
  }, async (req) => trainerDiscounts.listFor(req.auth!.userId))

  app.post('/api/trainer/me/discounts/:id/revoke', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'ألغ خصما أصدرته ولم يستعمل بعد' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return trainerDiscounts.revoke(req.auth!.userId, id)
  })

  const planContent = z.object({
    kind: z.literal('trainer'),
    /* والحدودُ من `plan-limits.ts` — تقرؤها الشاشةُ فتسمّي ما تجاوزها قبل أن يُرسَل */
    summaryAr: z.string().max(PLAN_MAX.summaryAr).nullish(),
    /* المعرّفُ لا يتكرّر في خطّةٍ واحدة.

       كان المعرّفُ يُشتقُّ من الموضع في الواجهة (`T${length + 1}`)، فمع
       الحذفِ يُعاد رقمٌ قائمٌ ويصير في الخطّة محوران بمعرّفٍ واحد — والخادمُ
       يقبلهما. والواجهةُ صارت تشتقّه من أكبرِ ما أُعطي، لكنّ الحدَّ يُثبَّت
       هنا أيضا: عميلٌ قديمٌ أو طلبٌ يدويٌّ لا يكسر خطّةً بصمت. */
    modules: z.array(z.object({
      moduleId: z.string().max(64), titleAr: z.string().min(PLAN_TITLE_MIN).max(PLAN_MAX.moduleTitle),
      outcomeAr: z.string().max(PLAN_MAX.outcomeAr).nullish(), activityAr: z.string().max(PLAN_MAX.activityAr).nullish(),
      /* ═══ ولماذا سقفُ المتن هو سقفُ التأليف نفسُه ═══

         كان هنا ٦٠٠٠ وحدَه في المنصّة كلِّها: التأليفُ واستيرادُ الكتالوج على
         ٤٠٠٠٠ (`MAX_BODY_CHARS`)، وخطّةُ المدرّب على ٦٠٠٠. ومتونُ الكتالوج
         تُحمَّل في الخطّة بدءا (`modules: w.course.baseModules`) ثمّ تُرسَل مع
         كلّ حفظ — فكان كلُّ حفظٍ يسقط ٤٢٢ على «modules.0.bodyAr» في كلّ دورةٍ
         لها متونٌ مؤلَّفة. وهي مئةٌ وواحدٌ وتسعون متنا من مئةٍ وواحدٍ وتسعين:
         **لا متنَ واحدٌ تحت السقف**، ومتوسّطُها ٢٣ ألفا وأطولُها ٣٥ ألفا.

         فلم يكن المدرّبُ يعجز عن حفظ المتن وحدَه، بل عن حفظ **أيّ** مرحلةٍ من
         مراحل التجهيز: الحفظُ يرسل `content` كاملا، فيسقط كلُّه بمتنٍ لم يمسّه.

         والسقفُ يُستورَد ولا يُكتب رقما: رقمان يقولان الشيءَ نفسَه يفترقان،
         وهذا افتراقُهما. */
      artifactAr: z.string().max(PLAN_MAX.artifactAr).nullish(), bodyAr: z.string().max(MAX_BODY_CHARS).nullish(),
      /* ع-٢: مفتاحُ ملفِّ المحتوى النظريّ. والصفُّ يُنشأ قبل الرفع، فما
         يصل هنا إشارةٌ إليه لا ملفّ — ويُقابَل بالصفوف عند العرض، فمفتاحٌ
         لا صفَّ له لا يعرض شيئا. */
      bodyFileKey: z.string().trim().max(120).nullish(),
      bodyFileName: z.string().trim().max(200).nullish(),
      bodyFileMime: z.string().trim().max(120).nullish(),
    })).max(40).superRefine((mods, ctx) => {
      const seen = new Set<string>()
      for (const [i, m] of mods.entries()) {
        if (seen.has(m.moduleId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [i, 'moduleId'],
            message: `معرّف المحور «${m.moduleId}» مكرّر في الخطّة`,
          })
        }
        seen.add(m.moduleId)
      }
    }),
    /* نوعُ المصدر — يُقرأ في شاشة المتعلّم فيُعرَض بأيقونته واسمه. والقائمةُ
       بيضاءُ لا حرّة: نوعٌ مخترَعٌ يصير «رابطا» عند القراءة، ويُردّ هنا كي
       لا يُحفظ أصلا. */
    /* ═══ د-٣: ورابطٌ **أو** ملفٌّ مرفوع ═══

       كان `url` إلزاميّا بصيغةِ رابط. و«ملفّ» نوعٌ يُختار من القائمة منذ
       البداية — فكان المدرّبُ يختاره ثمّ يُطالَب برابطٍ لا يملكه، فيلصق
       رابطا ويسمّيه ملفّا أو يدع النوعَ كذبا.

       فصار أحدُهما يكفي، ويُردّ ما ليس فيه شيءٌ يُفتح: مصدرٌ بلا رابطٍ ولا
       ملفٍّ سطرٌ في شاشة المتعلّم لا يقود إلى شيء.

       ═══ والردُّ صار عند الإرسال لا عند الحفظ (٥ أكتوبر ٢٠٢٦) ═══

       كان هنا `superRefine` يردّ الحفظَ كلَّه بمصدرٍ واحدٍ بلا رابط. والحفظُ
       يرسل الخطّةَ كاملة، فمصدرٌ ناقصٌ في الخطوة الخامسة يُسقط حفظَ الأولى —
       والخطواتُ تُفتح بالترتيب، فلا يبلغ المدرّبُ الخامسةَ ليصلحه: **حُبس عن حفظ
       كلّ شيء**. ووقع فعلا: ما كتبه في لوح «موادّ دوراتك» القديم يُنقل إلى شعبة
       إعداده (`carryMaterials`)، وكلُّ سطرٍ في «المصادر» صار مصدرا — و«كتابُ فلان»
       بلا رابطٍ هو أكثرُ ما يُكتب هناك.

       فصار المصدرُ الناقصُ يُحفظ ويُسمّى في قائمة التجهيز، ويمنع الإرسالَ وحدَه
       (`buildChecklist`، بالقاعدة نفسِها `resourceHasSource`) — كالمواعيد
       والكرّاسات قبله. والمتعلّمُ لا يرى إلّا خطّةً اعتُمدت، ولا تُعتمد خطّةٌ لم تُرسَل. */
    resources: z.array(z.object({
      title: z.string().min(PLAN_TITLE_MIN).max(PLAN_MAX.resourceTitle),
      url: z.string().max(PLAN_MAX.resourceUrl).nullish(),
      kind: z.enum(RESOURCE_KINDS).nullish(), noteAr: z.string().max(500).nullish(),
      /* الصنفُ الذي اختاره المدرّب — والقائمةُ بيضاءُ كالأنواع: صنفٌ
         مخترَعٌ يُقرأ «عامّا» عند العرض، ويُردّ هنا كي لا يُحفظ أصلا. */
      category: z.enum(RESOURCE_CATEGORIES).nullish(),
      /* «ويحدّد متى تفتح للطالب طيلةَ الفصل» — للمسجَّل وحدَه، وفارغٌ يعني
         «مع أوّل يوم». ولا يُفحص هنا أنّه داخلَ الفصل: حدودُ الفصل تتبدّل
         باختيارِ فصلٍ آخر، ومصدرٌ يُردُّ حفظُه لتاريخٍ صار خارجَ المدى
         يَحبِس المدرّبَ عن حفظ خطّته كلِّها — والعرضُ يحكم لا الحفظ. */
      opensAt: z.string().datetime().nullish(),
      /* محورُ المصدر — ومنه متى يُفتح: بعد لقاء محوره، أو مع كرّاسته إن كان
         للقراءة المسبقة (`preReading`). وبلا محورٍ فهو للشعبة كلِّها. */
      moduleId: z.string().trim().max(64).nullish(),
      preReading: z.boolean().nullish(),
      bodyFileKey: z.string().trim().max(120).nullish(),
      bodyFileName: z.string().trim().max(200).nullish(),
      bodyFileMime: z.string().trim().max(120).nullish(),
    })).max(PLAN_MAX.resources),
    liveNoteAr: z.string().max(2000).nullish(),
    /* ═══ مدّةُ الشعبة — من متى إلى متى (٢٧ سبتمبر ٢٠٢٦) ═══

       تاريخان بلا ساعة، والشكلُ وحدَه يُفحص هنا: المعنى (النهايةُ بعد
       البداية، والبدءُ لم يمضِ، والطرفان معا) قاعدةٌ في
       `application/trainer/cohort-period.ts` تُحكَم في الخدمة وتردّ بلغة من
       يصحّح — ولو حُكمت هنا لقيل للمدرّب «Invalid string». وبلا هذين
       المفتاحين كان المخطّطُ يُسقطهما صامتا، فيحفظ المدرّبُ مدّتَه ولا تُحفظ. */
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
    endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
    /* ═══ مواعيدُ المحاور وكرّاساتُها (٢٧ سبتمبر ٢٠٢٦) ═══

       الشكلُ وحدَه هنا، كالمدّة: المعنى — أربعةُ مواعيدَ على الأقلّ، والجمعُ
       لمتجاورَين، والتواريخُ داخلَ المدّة ومتتابعة — قاعدةٌ في
       `application/trainer/axis-timeline.ts` تمنع الإرسالَ لا الحفظ: من رتّب
       نصفَ مواعيده ثمّ أغلق حاسوبه يجد نصفَه حين يعود. */
    slots: z.array(z.object({
      startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      moduleIds: z.array(z.string().max(64)).max(40),
      /* كرّاسةُ الموعد — ملفٌّ أو رابط، كالمصدر. والناقصُ يُحفظ ويُسمّى في
         قائمة التجهيز، ولا يُردّ حفظُ الخطّة كلِّها لأجله. */
      workbook: z.object({
        title: z.string().max(200).nullish(),
        url: z.string().max(500).nullish(),
        bodyFileKey: z.string().trim().max(120).nullish(),
        bodyFileName: z.string().trim().max(200).nullish(),
        bodyFileMime: z.string().trim().max(120).nullish(),
      }).nullish(),
    })).max(40).nullish(),
    /* ومنذ ١٧ أكتوبر ٢٠٢٦ تُشتقّ المواعيدُ من اللقاءات — والعلامةُ تقول ذلك (`planSlots`) */
    timing: z.literal('meetings').nullish(),
    /* ═══ كرّاسةُ الشعبة — واحدةٌ للمحاور كلِّها (٣٠ سبتمبر ٢٠٢٦) ═══

       ومعها `parts`: أين يبدأ كلُّ محورٍ فيها. والناقصُ يُحفظ ويُسمّى في قائمة
       التجهيز، كالمواعيد. */
    workbook: z.object({
      title: z.string().max(200).nullish(),
      url: z.string().max(500).nullish(),
      bodyFileKey: z.string().trim().max(120).nullish(),
      bodyFileName: z.string().trim().max(200).nullish(),
      bodyFileMime: z.string().trim().max(120).nullish(),
      parts: z.array(z.object({
        moduleId: z.string().max(64),
        whereAr: z.string().max(WORKBOOK_WHERE_MAX),
      })).max(40).nullish(),
      /* إقرارُ المدرّب أنّها على قالب وجيز (٦ أكتوبر ٢٠٢٦) — أو مادّتُه الجاهزة (٧ أكتوبر) */
      onTemplate: z.boolean().nullish(),
      ownMaterial: z.boolean().nullish(),
    }).nullish(),
    /* ═══ أو لكلّ محورٍ كرّاستُه — والمدرّبُ يختار (٦ أكتوبر ٢٠٢٦) ═══

       `workbookMode` يقول أيُّ الطريقتين تصل المتعلّم، و`workbooks` كرّاساتُ المحاور:
       لكلٍّ محورٌ أو محاورُ متجاورة. والتجاورُ والتغطيةُ قاعدةٌ في
       `application/trainer/cohort-workbooks.ts` (`workbookGroups`) تُقرأ بها كما
       هي الآن — فالشكلُ وحدَه هنا. وبلا هذين المفتاحين كان المخطّطُ يُسقطهما صامتا. */
    workbookMode: z.enum(WORKBOOK_MODES).nullish(),
    workbooks: z.array(z.object({
      moduleIds: z.array(z.string().max(64)).min(1).max(40),
      title: z.string().max(200).nullish(),
      url: z.string().max(500).nullish(),
      bodyFileKey: z.string().trim().max(120).nullish(),
      bodyFileName: z.string().trim().max(200).nullish(),
      bodyFileMime: z.string().trim().max(120).nullish(),
      onTemplate: z.boolean().nullish(),
      ownMaterial: z.boolean().nullish(),
    })).max(40).nullish(),
    /* ═══ مستوى الشعبة — مدًى من مستوًى إلى مستوى (٦ أكتوبر ٢٠٢٦) ═══

       الشكلُ وحدَه هنا، كالمدّة: طرفان من الثلاثة. وترتيبُهما واتّصالُ ما بينهما
       قاعدةٌ في `application/trainer/cohort-level.ts` (`asLevelRange`) — وبلا هذا
       المفتاح كان المخطّطُ يُسقطه صامتا، فيختار المدرّبُ مستواه ولا يُحفظ. */
    level: z.object({ from: z.enum(COHORT_LEVELS), to: z.enum(COHORT_LEVELS) }).nullish(),
    /* ═══ ولمن هي وماذا يريد متعلّمُها — برموز التشخيص (٦ أكتوبر ٢٠٢٦) ═══

       رموزٌ من قوائم التشخيص وحدَها وفي حدّها — والرمزُ المخترَعُ يُردّ هنا كي لا
       يُحفظ رمزٌ لا يقابله شيءٌ يوم تُوصَل بالمطابقة. والقاعدةُ في
       `application/trainer/cohort-audience.ts`. */
    audience: z.object({
      stages: z.array(z.enum(AUDIENCE_STAGES as [string, ...string[]])).max(MAX_AUDIENCE_STAGES),
      goals: z.array(z.enum(AUDIENCE_GOALS.map((g) => g.code) as [string, ...string[]])).max(MAX_AUDIENCE_GOALS),
    }).nullish(),
    /* وسقط `proposals` من المخطّط (د-٦): كان اسمُ الدورة يُكتب على النسخة
       القائمة من داخل خطّة شعبة فيُعيد تسميةَ الشهادات الصادرة. ثمّ مرّ
       بقناته (ح-٣)، ثمّ أُغلق بابُه كلُّه (ق٥ · ١٧ سبتمبر ٢٠٢٦). والمحفوظُ
       قبلَه في `content` لا يُمسّ — والمخطّطُ يُسقط المفتاحَ الزائدَ ولا
       يردّ الحفظ، فلا تسقط خطّةٌ قديمةٌ عند أوّل حفظ. */
  })

  app.get('/api/trainer/cohorts/:id/workspace', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'ورشة شعبتي — كلّ ما أعدّله وقائمة ما بقي عليّ' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return plans.workspace(req.auth!.userId, id)
  })

  /* ═══ كرّاسةُ وجيز مملوءةً بخطّتي (٧ أكتوبر ٢٠٢٦) ═══

     ملفُّ Word يُنزَّل من الخطوة الثالثة: للدورة كلِّها، أو بـ`?modules=a,b` لكرّاسة
     محورٍ أو مجموعةٍ متجاورة. والمدرّبُ وحدَه وفي شعبته (`ownedCohort` في الخدمة). */
  app.get('/api/trainer/cohorts/:id/workbook-template', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'قالب كرّاسة وجيز بصيغة Word مملوءا بخطّة الشعبة — للدورة أو لمحاور بعينها' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const { modules } = z.object({ modules: z.string().max(2000).optional() }).parse(req.query)
    const ids = modules ? modules.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 40) : undefined
    const { fileName, data } = await plans.workbookTemplate(req.auth!.userId, id, ids)
    return reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      .header('content-disposition', `attachment; filename="wajeez-workbook.docx"; filename*=UTF-8''${encodeURIComponent(fileName)}`)
      .header('cache-control', 'no-store')
      .send(data)
  })

  app.put('/api/trainer/cohorts/:id/plan', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'حفظ محتوى شعبتي مسودّة: مدّتها ومحاورها وتطبيقها ومصادرها' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return plans.savePlan(req.auth!.userId, id, planContent.parse(req.body))
  })

  /* ═══ «انسخ من شعبةٍ أخرى» — المحاورُ والمهامُّ والمصادرُ بتواريخَ تبدأ من يومٍ يختاره (١١ أكتوبر ٢٠٢٦) ═══
     والأحكامُ في رأس `cohort-copy.service.ts`. */
  const copies = new CohortCopyService(prisma)
  app.post('/api/trainer/cohorts/:id/plan/copy', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'نسخ خطّة شعبة أخرى لي لنفس الدورة إلى هذه — بتواريخ مزاحة' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      sourceCohortId: z.string().uuid(),
      startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).strict().parse(req.body)
    return copies.copyFrom(req.auth!.userId, id, body)
  })

  /* ═══ وتعديلاتٌ اقترحتها الإدارةُ على خطّتي — أقبل كلًّا أو أرفضه (٨ أكتوبر ٢٠٢٦) ═══

     القبولُ حفظٌ منه بأبوابه هو (`plan-edit.service.ts`): ما يردّه حفظُه يردّه، وما
     تغيّر موضعُه بعد الاقتراح لا يُكتب فوقه إلّا إن اختار ذلك (`force`). */
  const planEdits = new PlanEditService(prisma)

  app.get('/api/trainer/cohorts/:id/plan-edits', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'التعديلات التي اقترحتها الإدارة على خطّة شعبتي — قبلها وبعدها' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return planEdits.forTrainer(req.auth!.userId, id)
  })

  /* ═══ وأوقاتُ الدورات القريبة من دورتي — أتجنّبها وأنا أختار موعدَ لقائي (٢٢ أكتوبر ٢٠٢٦، `term-clash.service.ts`) ═══ */
  const clashes = new TermClashService(prisma)
  app.get('/api/trainer/cohorts/:id/nearby-times', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'لقاءات دورات قريبة من دورتي في نافذة جدولتها — لأتجنب التعارض' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return { nearby: await clashes.nearbyFor(req.auth!.userId, id) }
  })

  app.post('/api/trainer/plan-edits/:editId/accept', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'أقبل تعديلا مقترحا — يكتب في خطّتي' },
  }, async (req) => {
    const { editId } = z.object({ editId: z.string().uuid() }).parse(req.params)
    const { force } = z.object({ force: z.boolean().optional() }).parse(req.body ?? {})
    return planEdits.accept(req.auth!.userId, editId, { force })
  })

  app.post('/api/trainer/plan-edits/:editId/reject', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'أرفض تعديلا مقترحا — ولي أن أقول لماذا' },
  }, async (req) => {
    const { editId } = z.object({ editId: z.string().uuid() }).parse(req.params)
    const { noteAr } = z.object({ noteAr: z.string().max(1000).optional() }).parse(req.body ?? {})
    return planEdits.reject(req.auth!.userId, editId, noteAr)
  })

  app.post('/api/trainer/cohorts/:id/plan-edits/accept-all', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'أقبل كلّ ما ينتظر — وما تغيّر موضعه يبقى منتظرا ويسمّى' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return planEdits.acceptAll(req.auth!.userId, id)
  })

  app.patch('/api/trainer/cohorts/:id', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: 'تعديل بيانات شعبتي — الاسم واللغة. والمدّة مع الخطّة، والسعر للإدارة' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    /* لا `strict`: المفتاحُ الماليُّ يصل الخدمةَ فتردّه باسمه، لا يُبتلع بصمت */
    const body = z.object({
      title: z.string().min(3).max(200).optional(), startsAt: z.coerce.date().optional(), endsAt: z.coerce.date().optional(),
      daysOfWeek: z.array(z.string()).optional(), startTime: z.string().max(5).optional(), timezone: z.string().max(64).optional(),
      language: z.string().max(40).optional(), deliveryMode: z.enum(['remote', 'in_person', 'hybrid']).optional(),
    }).passthrough().parse(req.body)
    void TRAINER_EDITABLE_COHORT_FIELDS
    return plans.updateCohort(req.auth!.userId, id, body as Record<string, unknown>)
  })

  /* ═══ وبابُ فصلِ الشعبة أُغلق على المدرّب (١٧ سبتمبر ٢٠٢٦) ═══

     صحّح صاحبُ المنصّة: «القصدُ كان لدينا في الإدارة نكون قد اعتمدنا الدورةَ
     في فصلٍ معيّن فتتقيّد إجاباتُه حول أوقات الجلسات في هذه المدّة فقط».

     فانتقل المسلكان إلى الإدارة: `POST /api/admin/cohorts/open-for-trainer`
     يفتح الشعبةَ بفصلها ومدرّبها في فعلٍ واحد، و`POST /api/admin/cohorts/:id/term`
     يسمّي فصلَ شعبةٍ قائمة. والمدرّبُ يقرأ الفصلَ في رأس ورشته ولا يكتبه. */


  app.post('/api/trainer/cohorts/:id/plan/submit', {
    preHandler: requirePermission('trainer.cohort.plan'),
    schema: { tags: ['trainer-ops'], summary: '«أوافق على كلّ ما في الشعبة» — وترسل للاعتماد' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const { confirm } = z.object({ confirm: z.boolean() }).parse(req.body ?? {})
    return reply.status(201).send(await plans.submit(req.auth!.userId, id, confirm))
  })

  /* ═══ وبابُ «تسجيلٌ من رابط» أُغلق (١٧ سبتمبر ٢٠٢٦) ═══

     سأل صاحبُ المنصّة: «ما الرابطُ الذي تتوقّعه منه وأنت تعلم أنّ التدريبَ
     من خلال زووم خاصٍّ فينا؟» — وكان ضرَرُه أكبرَ من سؤالٍ زائد: هو
     **الخانةُ الوحيدةُ في شاشة اللقاءات التي تقبل رابطا**، فمن يملك زووم
     خاصًّا يلصق فيها رابطَ اجتماعه هو فيصل المتعلّمين، ويخرج اللقاءُ من
     حساب الأكاديميّة إلى حسابه بلا أن تعلم المنصّة.

     ورفعُ الملفّ باقٍ مؤقّتا حتّى يُشبَك زووم ويصل التسجيلُ من سحابته.
     وبابُ الإدارة `POST /api/admin/sessions/:id/recordings` باقٍ للحالة
     الشاذّة — لقاءٌ عُقد خارجَ زووم، أو ملفٌّ يُنقَذ بيد. */

  app.get('/api/trainer/my-cohorts', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'شعبي — جلساتها ومسجلوها وتقدمهم ومحتواها بروابط موقعة' },
  }, async (req) => {
    const rows = await enrollments.trainerCohorts(req.auth!.userId)
    return rows.map((r) => ({ role: r.role, cohort: signCohortContent(r.cohort, cohorts, { revealPasscode: true }) }))
  })

  /* صفحةُ الشعبة الواحدة (٨ سبتمبر ٢٠٢٦): التجهيزُ من الورشة، والتشغيلُ من
     هنا — الشعبةُ بعينها لا القائمةُ كلُّها. والبطاقاتُ في «شعبي» من الموجز. */
  app.get('/api/trainer/cohorts/summary', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'شعبي موجزة — حالة كلّ وما أنجز من تجهيزها وما يليه' },
  }, async (req) => plans.summaries(req.auth!.userId))

  app.get('/api/trainer/cohorts/:id/ops', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'تشغيل شعبة واحدة — جلساتها ومسجّلوها وموادّها وتكاليفها' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const r = await enrollments.trainerCohort(req.auth!.userId, id)
    return { role: r.role, cohort: signCohortContent(r.cohort, cohorts, { revealPasscode: true }) }
  })

  /* جدولي عبر شعبي — خطٌّ زمنيٌّ واحدٌ ومعه التزاحمُ بين شعبه هو.
     وحارسُ الإسناد يمنع الجديدَ المتعارض، ولا يمنع جلستَين أُضيفتا بعد
     الإسناد إلى شعبتَين قائمتَين — فهذه الشاشةُ هي التي تُظهرهما. */
  app.get('/api/trainer/me/schedule', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'جدولي — جلسات شعبي كلّها في خطّ زمنيّ واحد' },
  }, async (req) => {
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(120).optional() }).parse(req.query)
    return deadlines.forTrainer(req.auth!.userId, new Date(), days ?? 30)
  })

  app.post('/api/trainer/sessions/:sessionId/attendance', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'تسجيل حضور متعلم في جلسة من شعبي — يعيد حساب تقدمه' },
  }, async (req) => {
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.params)
    const body = z.object({
      enrollmentId: z.string().uuid(),
      status: z.enum(['present', 'late', 'absent', 'excused']),
      note: z.string().max(500).optional(),
    }).parse(req.body)
    return progress.markAttendance(req.auth!.userId, sessionId, body.enrollmentId, body.status, body.note)
  })

  /* ═══ وسقط رفعُ ملفّ التسجيل من يد المدرّب (٣٠ سبتمبر ٢٠٢٦) ═══

     كان `POST /api/trainer/sessions/:sessionId/recordings` يسجّل ملفّا ويُعطي
     رابطَ رفع. والتسجيلُ يصل من Zoom وحدَه (`recording.completed`)، ويُطفأ
     تنزيلُه آليّا. وقرارُ صاحب المنصّة: آليٌّ كلُّه — لا رفعَ ولا رابطَ
     احتياطيّ («zoom will record anyway… i need it to be automated»). */

  /* ── أدوات الدورة في يد مدربها ──

     المدرب كان يستطيع تصحيح الواجب ولا يستطيع تأليفه، ويستطيع رفع تسجيل الجلسة
     ولا يستطيع رفع كرّاستها. السبب أن كلا الفعلين كان خلف صلاحية إدارية عامة
     (material.manage و cohort.manage) تُعطي حاملها كل الشعب — فمنحُها للمدرب
     يفتح له شعب غيره. فالفعلان هنا بصلاحيته هو (trainer.cohort.operate) خلف
     assertCohortTrainer: شعبته وحدها، لا شعبة سواه. */

  /* ═══ ورفعُ «موادّ الشعبة» من المدرّب أُغلق (١٥ سبتمبر ٢٠٢٦) ═══

     قرارُ صاحب المنصّة: تُغلَق الخانةُ والمسلكُ معا، وتُحذف اختباراتُه —
     «nothing is real for now».

     والعلّةُ أنّه كان يكتب `LearningMaterial` بحالة `active`، ولا حالةَ
     انتظارٍ في ذلك الصفّ أصلا، فيصل المسجَّلين من `learnerCohortView`
     لحظتَه. فكان البابَ الوحيدَ الذي ينشر به المدرّبُ على طلبته بلا أن
     تراه الإدارة — وسائرُ ما يصلهم يمرّ باعتمادٍ: المصادرُ في الخطّة،
     واللقاءاتُ في طابور الإدارة.

     وما كان يحمله له بابُه المعتمَد: ملفٌّ للمتعلّم في «كتبٌ وملفّات»،
     وملفُّ لقاءٍ بعينه يُرفق باللقاء في خطوته.

     ⚠️ وقد حذفتُه أوّلَ مرّةٍ من عندي فسقطت أربعةُ اختباراتٍ في CI، فرَدَدتُه
     ورفعتُ الأمرَ. وهذه المرّةُ بقرارٍ — والاختباراتُ تذهب معه لأنّ المحروسَ
     نفسَه أُزيل، لا لتُخضَرَّ الجولة.

     ورفعُ الإدارة باقٍ (`/api/admin/cohorts/:id/materials`): لها شاشتُها
     وصلاحيّتُها، وهي من تعتمد أصلا. */

  app.post('/api/trainer/cohorts/:id/assessments', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'إنشاء واجب أو اختبار أو مشروع لشعبتي' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      title: z.string().min(3), type: z.enum(['assignment', 'quiz', 'project']),
      moduleId: z.string().trim().min(1).max(64).optional(), briefAr: z.string().max(4000).optional(), maxScore: z.number().int().min(1).optional(),
      passScore: z.number().int().optional(), dueAt: z.coerce.date().optional(), rubricId: z.string().uuid().optional(),
      /* المرفقات — نموذجٌ يُملأ أو مرجعٌ يُقرأ قبل التسليم: رابطٌ، أو ملفٌّ مرفوع */
      attachments: TASK_ATTACHMENTS.optional(),
      items: z.array(z.object({ prompt: z.string().min(2), kind: z.enum(['text', 'choice', 'file']).optional(), maxScore: z.number().int().optional() })).optional(),
    }).parse(req.body)
    await enrollments.assertCohortTrainer(req.auth!.userId, id)
    /* وبعد اعتماد خطّته تُنشأ مسودّةً تنتظر الإدارة (٣ج-٣) — والخدمةُ تحكم بذلك */
    return reply.status(201).send(await assessments.createAssessment(req.auth!.userId, { ...body, cohortId: id }, { byTrainer: true }))
  })

  /* ── تعديلُ تكليفٍ وحذفُه ──

     المعرّفُ في المسار هو معرّفُ التكليف لا الشعبة: الخدمةُ تستخرج شعبتَه
     منه ثمّ تتحقّق أنّها من شعب المنادي (`assertAssessmentTrainer`) — فلا
     يُعدَّل تكليفُ شعبةٍ ليست له بمعرّفٍ يُخمَّن. */

  app.patch('/api/trainer/assessments/:assessmentId', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'تعديل تكليف في شعبتي' },
  }, async (req) => {
    const { assessmentId } = z.object({ assessmentId: z.string().uuid() }).parse(req.params)
    const body = z.object({
      title: z.string().min(3).optional(),
      /* النصُّ الفارغ يعني «امحُ التعليمات» — فيصير null لا سلسلةً فارغة */
      briefAr: z.string().max(4000).nullable().optional(),
      type: z.enum(['assignment', 'quiz', 'project']).optional(),
      maxScore: z.number().int().min(1).optional(),
      dueAt: z.coerce.date().nullable().optional(),
      /* محورُ المهمّة — منه متى تُفتح وآخرُ موعدها الافتراضيّ (٢٧ سبتمبر ٢٠٢٦) */
      moduleId: z.string().trim().min(1).max(64).nullable().optional(),
      /* المصفوفةُ الفارغةُ تعني «امحُ المرفقات» — كالنصّ الفارغ للتعليمات */
      attachments: TASK_ATTACHMENTS.optional(),
    }).parse(req.body)
    return assessments.updateAssessment(req.auth!.userId, assessmentId, body)
  })

  app.delete('/api/trainer/assessments/:assessmentId', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'حذف تكليف لم يسلّم فيه' },
  }, async (req) => {
    const { assessmentId } = z.object({ assessmentId: z.string().uuid() }).parse(req.params)
    return assessments.deleteAssessment(req.auth!.userId, assessmentId)
  })

  /* ── وسحبُ طلبٍ لم تقرّره الإدارةُ بعد (٣ج-٣) ──

     بعد اعتماد الخطّة يصير تعديلُ المنشورة وحذفُها طلبا ينتظر. ومن غيّر رأيه
     قبل القرار يسحبه — ويبقى المعتمَدُ كما هو عند متعلّميه. */
  app.post('/api/trainer/assessments/:assessmentId/withdraw-change', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'سحب طلب تعديل مهمّة أو حذفها قبل قرار الإدارة' },
  }, async (req) => {
    const { assessmentId } = z.object({ assessmentId: z.string().uuid() }).parse(req.params)
    return assessments.withdrawChange(req.auth!.userId, assessmentId)
  })

  /* ── مخاطبة الشعبة، واقتراح تأجيل جلسة ──

     الفعلان بصلاحيته هو خلف assertCohortTrainer: شعبته وحدها لا شعبة سواه.
     ومعرّف الشعبة في المسار لا في الجسم — فلا يُخاطب شعبةً بمعرّفٍ يُخمَّن. */

  app.post('/api/trainer/cohorts/:id/messages', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'رسالة إلى الشعبة كلّها أو إلى متعلّم فيها — تسجّل وتوصّل' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      audience: z.enum(['cohort', 'learner', 'advisors']),
      enrollmentId: z.string().uuid().optional(),
      body: z.string().min(2).max(2000),
    }).parse(req.body)
    await enrollments.assertCohortTrainer(req.auth!.userId, id)
    return reply.status(201).send(await messages.send(req.auth!.userId, id, body))
  })

  app.get('/api/trainer/cohorts/:id/messages', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'سجلّ ما أرسل في شعبتي' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    await enrollments.assertCohortTrainer(req.auth!.userId, id)
    return messages.list(id)
  })

  /* ══════ جدولةُ المدرّب — داخلَ نافذة الإدارة ══════

     كان المدرّبُ يملك `reschedule` وحدَه: **اقتراحا** يُرفع إلى طابور
     موافقاتٍ على شاشة الإدارة. وهو طابورٌ بُني ليعوّض صلاحيّةً لم تُمنح.

     فصار له بابان: هذان — يقعان الآن داخلَ حدّ الإدارة — وبقي الاقتراحُ لما
     يقع **خارجَ** الحدّ، فالإدارةُ على الاستثناء لا على الروتين. ثمّ صار النقلُ
     كلُّه بيده (١٧ سبتمبر ٢٠٢٦)، وذهب الاقتراحُ (٢٧ أكتوبر ٢٠٢٦، أسفلَه). */

  app.get('/api/trainer/cohorts/:id/schedule-window', {
    preHandler: requirePermission('trainer.cohort.schedule'),
    schema: { tags: ['trainer-ops'], summary: 'حدودي في هذه الشعبة — تقرأ قبل المحاولة لا بعد الرفض' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return cohorts.scheduleWindowFor(req.auth!.userId, id)
  })

  app.post('/api/trainer/cohorts/:id/sessions', {
    preHandler: requirePermission('trainer.cohort.schedule'),
    schema: { tags: ['trainer-ops'], summary: 'إضافة لقاء في شعبتي — داخل نافذة الإدارة وسقفها' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      title: z.string().min(2).max(160),
      startsAt: z.coerce.date(),
      /* والنهايةُ صارت مطلوبةً: «يحدّد أيَّ ساعةٍ وإلى أيّ ساعة» (١٥ سبتمبر
         ٢٠٢٦). وكانت تُترك فتُفترض ساعتان في Zoom — رقمٌ يُخمَّن على وقتِ
         عشرين إنسانا، ويُقفَل الاجتماعُ عليهم وهم فيه. */
      endsAt: z.coerce.date(),
      timezone: z.string().max(64).optional(),
      moduleId: z.string().max(64).optional(),
      /* ومحاورُ اللقاء — محورٌ أو أكثر (٤ أكتوبر ٢٠٢٦، وكانت «محورٌ أو محوران»).
         ووقتُه في وقتها يُفحص في الخدمة لا في الشاشة وحدَها: قاعدةٌ في الزرّ
         وحدَه لا تمنع طلبا يُرسَل بيدٍ أخرى. */
      moduleIds: sessionAxesSchema.optional(),
      /* نبذةُ اللقاء — صارت لكلّ لقاءٍ لا للشعبة كلِّها */
      noteAr: z.string().max(2000).nullish(),
      /* وملفٌّ اختياريٌّ يُرفق به */
      attachmentKey: z.string().trim().max(120).nullish(),
      attachmentName: z.string().trim().max(200).nullish(),
      attachmentMime: z.string().trim().max(120).nullish(),
      /* و`withZoom` سقطت (١٧ سبتمبر ٢٠٢٦): نيّةُ الاجتماع تُقرأ من
         `Cohort.deliveryMode` لا تُسأل من المدرّب. والمتنُ `strict` كي
         يُردّ عميلٌ قديمٌ يرسلها بخطإٍ مسمًّى لا بابتلاعٍ صامت. */
    }).strict().superRefine((b, ctx) => {
      if (b.endsAt <= b.startsAt) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'نهاية اللقاء قبل بدايته', path: ['endsAt'] })
        return
      }
      /* ═══ ساعتان حدًّا أدنى — والفحصُ هنا لا في الشاشة وحدَها ═══
         كان المفحوصُ أنّ النهايةَ بعد البداية وحدَها، فلقاءٌ من عشر دقائق
         يمرّ ويصير اجتماعَ زووم ويصل المسجَّلين. والقاعدةُ من موضعها
         (`session-length.ts`) لا مكتوبةً بيدها هنا وهناك. */
      if (sessionTooShort(b.startsAt, b.endsAt)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: SHORT_SESSION_AR, path: ['endsAt'] })
      }
    }).parse(req.body)
    return reply.status(201).send(await cohorts.trainerAddSessionWithMeeting(req.auth!.userId, id, body))
  })

  app.patch('/api/trainer/sessions/:sessionId', {
    preHandler: requirePermission('trainer.cohort.schedule'),
    schema: { tags: ['trainer-ops'], summary: 'نقل لقاء في شعبتي — داخل النافذة، بلا طابور موافقات' },
  }, async (req) => {
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.params)
    const body = z.object({
      startsAt: z.coerce.date(),
      endsAt: z.coerce.date().optional(),
      /* والنقلُ بابٌ ثانٍ إلى الطول: من نقل وقصّر تخطّى الحدَّ من حيث لا
         يُفحَص. والنهايةُ اختياريّةٌ هنا، فما لم تُرسَل لا طولَ يُفحَص. */
      /* وسببُ النقل يقرؤه متعلّموه مع موعده الجديد — والمعتمَدُ لا يُنقل بدونه (`trainerMoveSession`، ٢٨ أكتوبر ٢٠٢٦) */
      reasonAr: z.string().trim().max(MOVE_WHY_MAX).optional(),
    }).superRefine((b, ctx) => {
      if (b.endsAt && b.endsAt <= b.startsAt) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'نهاية اللقاء قبل بدايته', path: ['endsAt'] })
        return
      }
      if (b.endsAt && sessionTooShort(b.startsAt, b.endsAt)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: SHORT_SESSION_AR, path: ['endsAt'] })
      }
    }).parse(req.body)
    return cohorts.trainerMoveSession(req.auth!.userId, sessionId, body)
  })

  /* ═══ ربطُ لقاءٍ بمحوره أو محاوره — بلا نقلٍ ولا انتظار ═══
     والعلّةُ في رأس `trainerSetSessionAxes`. */
  app.patch('/api/trainer/sessions/:sessionId/axes', {
    preHandler: requirePermission('trainer.cohort.schedule'),
    schema: { tags: ['trainer-ops'], summary: 'ربط لقاء في شعبتي بمحوره أو محاوره — في وقتها' },
  }, async (req) => {
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.params)
    const { moduleIds } = z.object({ moduleIds: sessionAxesRequired }).strict().parse(req.body)
    return cohorts.trainerSetSessionAxes(req.auth!.userId, sessionId, moduleIds)
  })

  /* ═══ حذفُ لقاء — لأنّ الشاشةَ كانت تأمر به ولا بابَ له ═══

     «احذف لقاءً أو راجعها لتوسيعه» في شاشة الجدولة، و«انقلها أو احذفها ثمّ
     اختر الفصل» في خطإ الفصل — وكلاهما يأمر بفعلٍ ليس في الواجهة البرمجيّة
     كلِّها. وهو كذلك مخرجُ الحلقة المغلقة: لقاءاتٌ ولّدتها الإدارةُ خارجَ
     الفصل لا تُنقل (النقلُ يمرّ بالنافذة التي يحاول فتحَها) — فتُحذف. */
  app.delete('/api/trainer/sessions/:sessionId', {
    preHandler: requirePermission('trainer.cohort.schedule'),
    schema: { tags: ['trainer-ops'], summary: 'حذف لقاء لم ينعقد من شعبتي' },
  }, async (req) => {
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.params)
    return cohorts.trainerDeleteSession(req.auth!.userId, sessionId)
  })

  /* ═══ يبدأ لقاءه مضيفا — والعلّةُ في رأس `trainerHostStart` ═══

     POST لا GET كتذكرة الاجتماع: رابطُ المضيف سرٌّ يفتح الغرفةَ بصلاحيّته،
     وGET يستقرّ في سجلّات الوسطاء وتاريخِ المتصفّح. */
  app.post('/api/trainer/sessions/:sessionId/host-start', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'رابط بدء لقائي مضيفا — يطلب من Zoom لحظته ولا يحفظ' },
  }, async (req) => {
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.params)
    return cohorts.trainerHostStart(req.auth!.userId, sessionId)
  })

  /* ═══ وذهبت أبوابُ «اقتراح التأجيل» (٢٧ أكتوبر ٢٠٢٦، المرحلة السادسة — ج) ═══
     يقترح المدرّبُ موعدا ويعتمده المدير — ولا يُقترح شيءٌ منذ ١٧ سبتمبر ٢٠٢٦: ينقل لقاءَه بنفسه (أعلاه).
     واختار صاحبُ المنصّة («a») أن يخرج هذا وحدَه، وتبقى أدواتُ التأجيل الأربع الأخرى. وما بقي معلَّقا
     أغلقه ترحيلُه (`20261027130000_close_session_reschedules`). */

  /* ── نقلُ الشعبة إلى فصلٍ آخر: المدرّبُ يطلب والإدارةُ تعتمد (١٧ أكتوبر ٢٠٢٦) ── */

  app.post('/api/trainer/cohorts/:cohortId/move-request', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'طلب نقل شعبتي إلى فصل آخر — الإدارة تعتمد' },
  }, async (req, reply) => {
    const { cohortId } = z.object({ cohortId: z.string().uuid() }).parse(req.params)
    const body = z.object({
      toYear: z.number().int().min(2020).max(2100),
      toSeason: z.string().min(1).max(20),
      reason: z.string().max(500),
    }).parse(req.body)
    await enrollments.assertCohortTrainer(req.auth!.userId, cohortId)
    return reply.status(201).send(await moves.request(req.auth!.userId, cohortId, body))
  })

  app.get('/api/trainer/cohort-moves', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'طلباتي لنقل الشعب وأين وقفت' },
  }, async (req) => moves.mine(req.auth!.userId))

  app.post('/api/trainer/cohort-moves/:id/withdraw', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'سحب طلب نقل معلّق' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return moves.withdraw(req.auth!.userId, id)
  })

  app.get('/api/admin/cohort-moves', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'طلبات نقل الشعب المعلّقة' },
  }, async () => moves.pending())

  app.post('/api/admin/cohort-moves/:id/review', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'اعتماد نقل شعبة إلى فصل آخر أو ردّه' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      action: z.enum(['approve', 'reject']),
      comment: z.string().max(500).optional(),
    }).parse(req.body)
    return moves.review(req.auth!.userId, id, body)
  })

  /* ═══ وتنقلها الإدارةُ بنفسها — بلا طلبٍ من المدرّب (٢٠ أكتوبر ٢٠٢٦) ═══
     قرارُ صاحب المنصّة: زرُّ «انقلها إلى موسم آخر» على الشعبة. والنقلُ نفسُه (`staffMove`) بفحصه وأثره. */
  app.post('/api/admin/cohorts/:cohortId/move', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'نقل شعبة إلى موسم آخر بقرار الإدارة' },
  }, async (req) => {
    const { cohortId } = z.object({ cohortId: z.string().uuid() }).parse(req.params)
    const body = z.object({
      toYear: z.number().int().min(2020).max(2100),
      toSeason: z.string().min(1).max(20),
      reason: z.string().min(1).max(500),
    }).parse(req.body)
    return moves.staffMove(req.auth!.userId, cohortId, body)
  })

  /* ═══ تأجيلُ شعب الشهر إلى الشهر التالي — نقترحه ويقبله المدرّبُ أو تتوقّف (٢٤ أكتوبر ٢٠٢٦) ═══
     قرارُ صاحب المنصّة لهذا الفصل: «بدأنا متأخّرين نوعا ما بالتسويق». والأثرُ في `cohort-postpone.service.ts`. */
  app.get('/api/admin/cohort-postpones/preview', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'شعب الشهر التي لم تبدأ وموعدها بعد التأجيل — لا يرسل شيء' },
  }, async (req) => {
    const q = z.object({ year: z.coerce.number().int().min(2020).max(2100), month: z.coerce.number().int().min(1).max(12) }).parse(req.query)
    return postpones.preview(q.year, q.month)
  })

  app.post('/api/admin/cohort-postpones', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'إرسال اقتراح التأجيل لمدربي الشعب المختارة' },
  }, async (req, reply) => {
    const body = z.object({
      cohortIds: z.array(z.string().uuid()).min(1).max(200),
      deadlineAt: z.coerce.date(),
      reasonAr: z.string().min(1).max(500),
    }).parse(req.body)
    return reply.status(201).send(await postpones.send(req.auth!.userId, body))
  })

  app.get('/api/admin/cohort-postpones', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'اقتراحات التأجيل وأين وقفت' },
  }, async () => postpones.list('next_month'))

  /* ═══ اختيارُ الموسم لشعب الموسم الأوّل — الإدارةُ تعاين ثمّ ترسل، والمدرّبُ يختار (٢١ نوفمبر ٢٠٢٦) ═══
     قرارُ صاحب المنصّة وعلّتُه في `season-choice.ts`، والأثرُ في `cohort-postpone.service.ts`. والسحبُ بباب
     `/api/admin/cohort-postpones/:id/withdraw` نفسِه، والعاملُ نفسُه يلغي ما مضت مهلتُه. */
  const seasonSendBody = z.object({
    cohortIds: z.array(z.string().uuid()).min(1).max(500),
    deadlineAt: z.coerce.date(),
  })
  app.get('/api/admin/cohort-season-choices/preview', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'شعب الموسم الجاري التي لم تبدأ ومدربوها — لا يرسل شيء' },
  }, async () => postpones.seasonPreview())

  app.post('/api/admin/cohort-season-choices', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'إرسال سؤال الموسم لمدربي الشعب المختارة — رسالة واحدة لكل مدرب' },
  }, async (req, reply) => {
    return reply.status(201).send(await postpones.seasonSend(req.auth!.userId, seasonSendBody.parse(req.body)))
  })

  /* معاينةُ الرسالة لأوّل مدرّبٍ في الاختيار قبل إرسالها — لا يُكتب بها شيء (٢٤ نوفمبر ٢٠٢٦) */
  app.post('/api/admin/cohort-season-choices/mail-preview', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'معاينة رسالة سؤال الموسم لأول مدرب في الاختيار — لا يرسل شيء' },
  }, async (req) => postpones.seasonMailPreview(seasonSendBody.parse(req.body)))

  /* إلغاءُ شعب المواسم القادمة دفعةً واحدة — يعاين ثمّ يلغي بالسبب الذي يصل المدرّب (١ ديسمبر ٢٠٢٦، `future-cohort-cancel.ts`) */
  app.get('/api/admin/future-cohorts/preview', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'الشعب المنشورة للمواسم القادمة التي لم تبدأ — لا يلغى شيء' },
  }, async () => futureCancel.preview())

  app.post('/api/admin/future-cohorts/cancel', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'إلغاء الشعب المختارة للمواسم القادمة بسبب يصل كل مدرب' },
  }, async (req) => {
    const body = z.object({
      cohortIds: z.array(z.string().uuid()).min(1).max(500),
      reasonAr: z.string().min(1).max(FUTURE_CANCEL_REASON_MAX),
    }).parse(req.body)
    return futureCancel.cancel(req.auth!.userId, body)
  })

  app.get('/api/admin/cohort-season-choices', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'أسئلة الموسم وما اختاره كل مدرب' },
  }, async () => postpones.list('season_choice'))

  app.post('/api/admin/cohort-postpones/:id/withdraw', {
    preHandler: requirePermission('cohort.manage'),
    schema: { tags: ['admin-cohorts'], summary: 'سحب اقتراح تأجيل لم يحسم — تبقى الشعبة في موعدها' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    return postpones.withdraw(req.auth!.userId, id)
  })

  app.get('/api/trainer/cohort-postpones', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'اقتراحات تأجيل شعبي التي تنتظر ردي' },
  }, async (req) => postpones.mine(req.auth!.userId))

  app.post('/api/trainer/cohort-postpones/:id/decide', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'قبول تأجيل شعبتي — أو عدم قبوله فتتوقف' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({ action: z.enum(['accept', 'decline']) }).parse(req.body)
    return postpones.decide(req.auth!.userId, id, body.action)
  })

  app.post('/api/trainer/cohort-postpones/:id/choose', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'إلغاء شعبتي بلا التزام، أو إعادة إطلاقها في موسم قادم أختاره لاحقا' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('season'), year: z.number().int().min(2020).max(2100), season: z.enum(TRAINING_SEASON_VALUES) }),
      z.object({ kind: z.literal('cancel') }),
      z.object({ kind: z.literal('later') }),
    ]).parse(req.body)
    return postpones.choose(req.auth!.userId, id, body)
  })

  app.get('/api/trainer/grading-queue', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'طابور المراجعة — تسليمات شعبي المعلقة فقط' },
  }, async (req) => assessments.trainerQueue(req.auth!.userId))

  /* والمرفوضُ آخرُ تسليمٍ لصاحبه — يُعاد فتحُه منها بـ«اطلب إعادة التسليم» (٢٠ أكتوبر ٢٠٢٦) */
  app.get('/api/trainer/grading-queue/rejected', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'التسليمات المرفوضة التي لم يعد أصحابها بعد — لإعادة فتحها' },
  }, async (req) => assessments.trainerRejected(req.auth!.userId))

  /* ═══ ملفُّ التسليم — بابٌ محروسٌ بدل مفتاحٍ يتسرّب ═══

     كان الطابورُ يُرجع `storageKey` خاما إلى شاشة المدرّب ولا مسارَ يفتحه:
     مفتاحُ ملفِّ متعلّمٍ في متنٍ يُقرأ من أدوات المتصفّح، ومُخرَجٌ لا سبيلَ
     إلى فتحه أصلا. فصار للمفتاح بابُه، وحارسُه الجلسةُ لا توقيعٌ في العنوان
     — كما قُرِّر لملفّات الشعبة في `cohort-file.routes.ts`: قارئُه داخلٌ
     بحسابه، فلا رابطَ يُنسخ في محادثةٍ ويُفتح بعد شهرٍ بلا حساب. */
  app.get('/api/v1/submission-files/:storageKey', {
    preHandler: requireAuth,
    schema: { tags: ['trainer-ops'], summary: 'قراءة ملفّ تسليم — لصاحبه ولمدرّب شعبته' },
  }, async (req, reply) => {
    const { storageKey } = z.object({ storageKey: z.string().min(10) }).parse(req.params)
    assertSafeKey(storageKey)
    await assessments.assertCanReadSubmissionFile(storageKey, req.auth!)
    const content = await getObject(storageKey)
    if (!content) {
      return reply.status(404).send({ error: { code: 'not_uploaded', message_ar: 'الملف لم يرفع بعد' } })
    }
    /* ما يُفتح في المتصفّح (PDF وصورةٌ وصوتٌ وفيديو ونصّ) يُفتح، وما سواه يُنزَّل باسمه: ملفٌّ
       رفعه متعلّمٌ لا يُعرض صفحةً من نطاق المنصّة. والنوعُ ممّا خُزّن لا من الطلب، ولا يُخمَّن
       (`nosniff` على كلّ ردٍّ من `app.ts`). */
    const meta = await getObjectMeta(storageKey)
    const mime = meta?.mime || 'application/octet-stream'
    const disposition = submissionFileInline(mime) ? 'inline' : 'attachment'
    reply.header('content-type', mime)
    reply.header('content-disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(meta?.originalName || storageKey)}`)
    return reply.send(content)
  })

  app.post('/api/trainer/submissions/:id/review', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'مراجعة تسليم — بدء/طلب إعادة/قبول/رفض بسبب' },
  }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({
      action: z.enum(['start_review', 'request_resubmit', 'accept', 'reject']),
      note: z.string().max(2000).optional(),
    }).parse(req.body)
    return assessments.reviewSubmission(req.auth!.userId, id, body.action, body.note)
  })

  app.post('/api/trainer/grade', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'تقدير درجة — كل تعديل لاحق يسجل في سجل لا يمحى' },
  }, async (req, reply) => {
    const body = z.object({
      submissionId: z.string().uuid().optional(), attemptId: z.string().uuid().optional(),
      score: z.number().min(0), maxScore: z.number().min(1),
      rubricScores: z.array(z.object({ criterionId: z.string().uuid(), score: z.number().min(0) })).optional(),
    }).parse(req.body)
    return reply.status(201).send(await assessments.grade(req.auth!.userId, body))
  })

  app.post('/api/trainer/submissions/:id/feedback', {
    preHandler: requirePermission('trainer.cohort.operate'),
    schema: { tags: ['trainer-ops'], summary: 'تغذية راجعة مكتوبة على تسليم من شعبي' },
  }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({ body: z.string().min(3).max(3000) }).parse(req.body)
    return reply.status(201).send(await assessments.addFeedback(req.auth!.userId, id, body.body))
  })

  /* ══════════ التحقق العام من الشهادات — بلا دخول ══════════ */

  /* ═══ ولا يُعدَّد بالتحقّق من عرف الترقيم (٨ نوفمبر ٢٠٢٦) ═══
     أرقامُ الشهادات مسلسلة (`WJ-CERT-2026-00001` فما بعده)، والتحقّقُ يردّ الاسمَ الكاملَ والدورة — وكان بلا سقف: فمن مشى
     على الأرقام واحدا بعد واحد جمع أسماءَ كلِّ من نال شهادة، وكتب في السجلّ صفّا لكلّ سؤال. فسقفٌ للنداءات، ومن سأل عن عشرة
     أرقامٍ لا وجودَ لها في ساعةٍ يُوقف — كما يُوقف من يجرّب رموزَ المسار الخاصّ. ومن يتحقّق من شهادةٍ بيده لا يبلغه. */
  const wrongNumbers = new CodeAttemptGuard()
  const guarded = async <T>(key: string, number: string, look: () => Promise<T>, reply: { status: (n: number) => { send: (b: unknown) => unknown } }) => {
    const n = number.trim().toUpperCase()
    if (!wrongNumbers.allows(key, n)) {
      return reply.status(429).send({ error: { code: 'too_many_numbers', message_ar: 'سألت عن أرقام كثيرة غير موجودة. أعد المحاولة بعد ساعة.' } })
    }
    try {
      return await look()
    } catch (e) {
      if (e instanceof AuthError && e.code === 'not_found') wrongNumbers.reject(key, n)
      throw e
    }
  }

  app.get('/api/v1/certificates/verify/:number', {
    config: { rateLimit: { max: 30, timeWindow: '10 minutes' } },
    schema: { tags: ['public'], summary: 'تحقق عام من شهادة برقمها — بيانات محدودة ويسجل كل تحقق' },
  }, async (req, reply) => {
    const { number } = z.object({ number: z.string().min(6).max(40) }).parse(req.params)
    return guarded(req.ip, number, () => certificates.verify(number, req.ip), reply)
  })

  /* وخطابُ التوصية برقمه — صفحتُه العامّة يفتحها صاحبُ العمل (`endorsement.service.ts`) */
  app.get('/api/v1/letters/:number', {
    config: { rateLimit: { max: 30, timeWindow: '10 minutes' } },
    schema: { tags: ['public'], summary: 'خطاب توصية من الأكاديمية برقمه — ويسجل تحققا من شهادته' },
  }, async (req, reply) => {
    const { number } = z.object({ number: z.string().min(6).max(40) }).parse(req.params)
    return guarded(req.ip, number, () => endorsements.view(number, req.ip), reply)
  })
}
