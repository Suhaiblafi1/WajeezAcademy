/* ═══ «ألغ شعب المواسم القادمة» — دفعةً واحدة، بسببٍ يصل كلَّ مدرّب (١ ديسمبر ٢٠٢٦) ═══

   القرارُ وعلّتُه في `src/application/trainer/future-cohort-cancel.ts`، والأثرُ في `server/services/future-cohort-cancel.service.ts`.
   يعاين أوّلا ولا يلغي: الشعبُ المنشورةُ التي لم تبدأ وفصلُها غيرُ الجاري، كلُّها مختارة. ثمّ السببُ يُحرَّر، ثمّ تأكيدٌ يقول كم
   شعبةً تُلغى وكم مدرّبا يصله الخبر — والإلغاءُ قرارُه هو. */

import { useCallback, useEffect, useState } from "react";
import { Ban, Loader2 } from "lucide-react";
import { apiGet, apiPost, permissionMessage } from "@/services/api";
import { Card, Panel } from "@/components/ui/Surface";
import Button from "@/components/ui/Button";
import { staffAreaCls } from "@/components/FormKit";
import { fmtDateTimeAr } from "@/utils/format";
import { countAr } from "@/application/text/count-ar";
import { COHORTS } from "@/application/trainer/season-choice";
import {
  FUTURE_CANCEL_DEFAULT_REASON_AR, FUTURE_CANCEL_REASON_MAX, futureCancelConfirmAr,
} from "@/application/trainer/future-cohort-cancel";

interface Row { cohortId: string; title: string; trainersAr: string[]; enrolled: number; firstAt: string | null; seasonAr: string | null }
interface Preview { currentAr: string; rows: Row[] }

export default function FutureCohortCancelBox({ onChanged, onFlash }: {
  onChanged: () => void;
  onFlash: (f: { kind: "ok" | "error"; text: string }) => void;
}) {
  const [data, setData] = useState<Preview | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState(FUTURE_CANCEL_DEFAULT_REASON_AR);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setData(null);
    apiGet<Preview>("/api/admin/future-cohorts/preview")
      .then((p) => { setData(p); setPicked(new Set(p.rows.map((r) => r.cohortId))); setConfirming(false); })
      .catch(() => setData({ currentAr: "", rows: [] }));
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const chosen = rows.filter((r) => picked.has(r.cohortId));
  const trainers = new Set(chosen.flatMap((r) => r.trainersAr)).size;
  const toggle = (id: string) => {
    setConfirming(false);
    setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };

  const cancel = async () => {
    setBusy(true);
    try {
      const r = await apiPost<{ cancelled: number; skipped: { cohortId: string; reasonAr: string }[] }>(
        "/api/admin/future-cohorts/cancel", { cohortIds: chosen.map((c) => c.cohortId), reasonAr: reason.trim() },
      );
      onFlash({ kind: "ok", text: `ألغينا ${countAr(r.cancelled, COHORTS)}، ووصل مدربيها السبب${r.skipped.length ? ` · تخطينا ${r.skipped.length}` : ""}` });
      load(); onChanged();
    } catch (e) {
      onFlash({ kind: "error", text: permissionMessage(e, "تعذر الإلغاء") });
    } finally {
      setBusy(false);
    }
  };

  if (data !== null && rows.length === 0) return null;

  return (
    <Panel as="section" className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 font-black"><Ban className="h-4 w-4 text-danger-ink" aria-hidden="true" />ألغ شعب المواسم القادمة</h2>
        <p className="mt-0.5 text-read text-muted-foreground">
          شعب منشورة لم تبدأ، وموسمها غير الموسم الحالي{data?.currentAr ? ` (${data.currentAr})` : ""}. ارفع العلامة عما تريد إبقاءه.
        </p>
      </div>

      {data === null ? (
        <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-teal-ink" /></div>
      ) : (
        <>
          <ul className="space-y-2">
            {rows.map((c) => (
              <li key={c.cohortId}>
                <Card as="label" className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" className="mt-1 accent-teal" checked={picked.has(c.cohortId)} onChange={() => toggle(c.cohortId)} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{c.title}</span>
                    <span className="block text-read text-muted-foreground">
                      {c.trainersAr.join("، ") || "بلا مدرب"} · {c.firstAt ? fmtDateTimeAr(c.firstAt) : "لا موعد بعد"}
                      {c.seasonAr ? ` · ${c.seasonAr}` : ""} · المسجلون {c.enrolled}
                    </span>
                  </span>
                </Card>
              </li>
            ))}
          </ul>

          <label className="block">
            <span className="mb-1.5 block text-read font-bold text-muted-foreground">السبب — يصل كل مدرب في جرسه وبريده كما هو</span>
            <textarea value={reason} rows={3} maxLength={FUTURE_CANCEL_REASON_MAX} className={staffAreaCls}
              onChange={(e) => { setReason(e.target.value); setConfirming(false); }} />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {!confirming ? (
              <Button tone="danger" disabled={chosen.length === 0 || !reason.trim() || busy} onClick={() => setConfirming(true)}>
                ألغ {countAr(chosen.length, COHORTS)}
              </Button>
            ) : (
              <>
                <span className="text-read font-bold">{futureCancelConfirmAr(chosen.length, trainers)}</span>
                <Button tone="danger" loading={busy} onClick={() => void cancel()}>نعم، ألغها</Button>
                <Button tone="secondary" disabled={busy} onClick={() => setConfirming(false)}>تراجع</Button>
              </>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
