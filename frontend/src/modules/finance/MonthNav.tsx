import { addMonths, type Month, monthOf, monthTitle, today } from "@/shared/month";
import { NextIcon, PrevIcon } from "@/shared/ui/icons";

export function MonthNav({ month, onChange }: { month: Month; onChange: (month: Month) => void }) {
  const current = monthOf(today());
  return (
    <div className="month-nav">
      <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => onChange(addMonths(month, -1))}><PrevIcon /></button>
      <div style={{ textAlign: "center" }}>
        <h2 aria-live="polite">{monthTitle(month)}</h2>
        {month !== current && <button type="button" className="small" style={{ color: "var(--brand)", minHeight: 28 }} onClick={() => onChange(current)}>Voltar para hoje</button>}
      </div>
      <button type="button" className="icon-btn" aria-label="Próximo mês" onClick={() => onChange(addMonths(month, 1))}><NextIcon /></button>
    </div>
  );
}
