import { useState } from "react";
import { money } from "@/shared/money";
import { type Month, shortDate, today } from "@/shared/month";
import { Checkbox, LoadState, Segments, useAction } from "@/shared/ui";
import { setPaid, useOverview } from "./api";
import { MonthNav } from "./MonthNav";
import { SettlementCard } from "./Settlement";
import { concerns, peopleIn, resolveView, shareOf, summarize, TOGETHER } from "./summary";
import type { Entry } from "./types";
import { useFinanceSheets } from "./useFinanceSheets";

interface Props { groupId: string | null; month: Month; onMonth: (month: Month) => void }

export function MonthScreen({ groupId, month, onMonth }: Props) {
  const query = useOverview(groupId, month);
  const [selected, setSelected] = useState<string | null>(null);
  const pay = useAction((entry: Entry, paid: boolean) => setPaid(entry.series_id, month, paid), ["finance"]);
  const data = query.data;
  const { add, show, sheets } = useFinanceSheets(data, month, groupId, false);

  if (!data) return <div className="page"><MonthNav month={month} onChange={onMonth} /><LoadState error={query.error} retry={query.refetch} /></div>;

  const active = data.people.filter((p) => p.active);
  const view = resolveView(data, selected);
  const summary = summarize(data, view);
  const viewed = peopleIn(data, view);
  const hiddenView = view !== TOGETHER && !viewed[0]!.visible;
  const ids = new Set(viewed.map((p) => p.id));
  const bills = data.entries.filter((e) => e.kind !== "income" && concerns(e, ids) && (e.kind !== "card" || e.amount_cents! > 0));
  const biggest = summary.categories[0]?.cents ?? 1;

  return (
    <>
      <div className="page">
        <MonthNav month={month} onChange={onMonth} />
        {active.length > 1 && (
          <Segments label="Ver de quem" value={view} onChange={setSelected}
            options={[...active.map((p) => ({ value: p.id, label: p.me ? "Você" : p.name })), { value: TOGETHER, label: "Juntos" }]} />
        )}

        {hiddenView ? (
          <p className="notice">{viewed[0]!.name} não mostra as próprias finanças neste grupo. Você vê só a parte nos gastos divididos.</p>
        ) : (
          <section className="card" aria-label="Resumo do mês">
            <div className="left">
              <span className="muted">{summary.left < 0 ? "Falta" : "Sobra"}</span>
              <strong className={summary.left < 0 ? "danger" : undefined}>{money(Math.abs(summary.left))}</strong>
            </div>
            <div className="sums">
              <div><span>Salários</span><span className="num">{money(summary.income)}</span></div>
              {(groupId || summary.shared > 0) && <div><span>Gastos divididos</span><span className="num">{money(-summary.shared)}</span></div>}
              <div><span>Gastos próprios</span><span className="num">{money(-summary.own)}</span></div>
              {summary.otherGroups > 0 && <div><span>Outros grupos</span><span className="num">{money(-summary.otherGroups)}</span></div>}
            </div>
            {summary.hidden.length > 0 && <p className="notice">Sem os dados de {summary.hidden.join(", ")}, que não mostra as finanças neste grupo.</p>}
          </section>
        )}

        {groupId && active.length > 1 && (view === TOGETHER || viewed[0]!.me) && (
          <SettlementCard groupId={groupId} month={month} people={data.people} />
        )}

        {bills.length === 0 ? (
          <div className="empty">
            <h2>Nenhum gasto neste mês</h2>
            <p>Toque em Adicionar para lançar um gasto, uma conta ou o salário.</p>
          </div>
        ) : (
          <section className="card" aria-labelledby="vencimentos">
            <h2 id="vencimentos">Vencimentos</h2>
            <ul className="bills">
              {bills.map((entry) => <BillRow key={entry.id} entry={entry} cents={shareOf(entry, ids)} busy={pay.busy}
                saving={pay.pending?.[0].id === entry.id ? pay.pending[1] : null}
                onPaid={(paid) => pay.run(entry, paid)} onOpen={() => show(entry)} />)}
            </ul>
          </section>
        )}

        {!hiddenView && summary.categories.length > 0 && (
          <section className="card" aria-labelledby="categorias">
            <h2 id="categorias">Por categoria</h2>
            {summary.categories.map((c) => (
              <div key={c.name} className="stack" style={{ gap: 6 }}>
                <div className="row"><span className="cut">{c.name}</span><span className="num">{money(c.cents)}</span></div>
                <div className="bar" aria-hidden="true"><i style={{ width: `${Math.max(2, (c.cents / biggest) * 100)}%` }} /></div>
              </div>
            ))}
          </section>
        )}
      </div>
      <button type="button" className="btn fab" onClick={add}>Adicionar</button>

      {sheets}
    </>
  );
}

function BillRow({ entry, cents, busy, saving, onPaid, onOpen }: {
  entry: Entry; cents: number; busy: boolean; saving: boolean | null; onPaid: (paid: boolean) => void; onOpen: () => void;
}) {
  const paid = saving ?? entry.paid_at !== null;
  const late = !paid && entry.due_date < today();
  const partial = cents !== entry.amount_cents;
  return (
    <li>
      <Checkbox label={`${entry.name}: pago`} checked={paid} disabled={busy || !entry.editable} onChange={onPaid} />
      <button type="button" className={`bill${paid ? " paid" : ""}`} disabled={!entry.editable && entry.kind !== "card"} style={{ opacity: 1 }} onClick={onOpen}>
        <span>
          <span className="cut" style={{ display: "block" }}>{entry.name}</span>
          <span className="small muted">
            {paid ? (entry.paid_by ? `Pago por ${entry.paid_by}` : "Pago") : <span className={late ? "late" : undefined}>{late ? "Venceu" : "Vence"} {shortDate(entry.due_date)}</span>}
            {entry.group_id && ", dividido"}
            {entry.items.length > 0 && `, ${entry.items.length} ${entry.items.length === 1 ? "compra" : "compras"}`}
          </span>
        </span>
        <span style={{ textAlign: "right" }}>
          <span className="num">{money(cents)}</span>
          {partial && <span className="small muted num" style={{ display: "block" }}>de {money(entry.amount_cents ?? 0)}</span>}
        </span>
      </button>
    </li>
  );
}
