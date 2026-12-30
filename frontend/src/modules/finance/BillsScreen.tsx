import { useState } from "react";
import { money } from "@/shared/money";
import { type Month, shortDate, today } from "@/shared/month";
import { LoadState } from "@/shared/ui";
import { useOverview } from "./api";
import { defaultClosing, expiry, shortExpiry } from "./cards";
import { CategoriesSheet } from "./CategoriesSheet";
import { MonthNav } from "./MonthNav";
import type { Entry } from "./types";
import { useFinanceSheets } from "./useFinanceSheets";

interface Props { groupId: string | null; month: Month; onMonth: (month: Month) => void }

const SECTIONS: { title: string; match: (e: Entry) => boolean }[] = [
  { title: "Salários", match: (e) => e.kind === "income" },
  { title: "Todo mês", match: (e) => e.kind === "expense" && e.recurring },
  { title: "Só neste mês", match: (e) => e.kind === "expense" && !e.recurring },
];

/** Cadastro: cartões e tudo o que existe no mês, por tipo. */
export function BillsScreen({ groupId, month, onMonth }: Props) {
  const query = useOverview(groupId, month);
  const [categories, setCategories] = useState(false);
  const data = query.data;
  const { add, addCard, show, sheets } = useFinanceSheets(data, month, groupId, true);
  if (!data) return <div className="page"><MonthNav month={month} onChange={onMonth} /><LoadState error={query.error} retry={query.refetch} /></div>;

  const who = (entry: Entry) => (entry.group_id ? "Dividido" : data.people.find((p) => p.id === entry.owner_id)?.name ?? "");
  const cards = data.entries.filter((e) => e.kind === "card");
  return (
    <>
      <div className="page">
        <MonthNav month={month} onChange={onMonth} />
        <section className="card" aria-labelledby="cartoes">
          <h2 id="cartoes">Cartões</h2>
          {cards.length === 0 && <p className="muted">Cadastre o cartão uma vez. Depois, ao adicionar um gasto, é só escolher pagar com ele.</p>}
          <ul className="bills">
            {cards.map((card) => <CardRow key={card.id} card={card} who={who(card)} onOpen={() => show(card)} />)}
          </ul>
          <button type="button" className="btn soft" onClick={addCard}>Adicionar cartão</button>
        </section>
        {SECTIONS.map(({ title, match }) => {
          const entries = data.entries.filter(match);
          if (entries.length === 0) return null;
          return (
            <section key={title} className="card" aria-label={title}>
              <h2>{title}</h2>
              <ul className="bills">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" className="bill" style={{ opacity: 1 }} disabled={!entry.editable} onClick={() => show(entry)}>
                      <span>
                        <span className="cut" style={{ display: "block" }}>{entry.name}</span>
                        <span className="small muted cut" style={{ display: "block" }}>
                          {[entry.recurring ? `Dia ${entry.due_day}` : shortDate(entry.due_date), entry.category, who(entry)].filter(Boolean).join(", ")}
                        </span>
                      </span>
                      <span className="num">{money(entry.amount_cents ?? 0)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <button type="button" className="btn soft" onClick={() => setCategories(true)}>Categorias</button>
      </div>
      <button type="button" className="btn fab" onClick={add}>Adicionar</button>
      {categories && <CategoriesSheet groupId={groupId} onClose={() => setCategories(false)} />}
      {sheets}
    </>
  );
}

function CardRow({ card, who, onOpen }: { card: Entry; who: string; onOpen: () => void }) {
  const state = expiry(card.expires_on, today());
  return (
    <li>
      <button type="button" className="bill" onClick={onOpen}>
        <span>
          <span className="cut" style={{ display: "block" }}>{card.name}</span>
          <span className="small muted" style={{ display: "block" }}>Fecha dia {card.closing_day ?? defaultClosing(card.due_day)}, vence dia {card.due_day}. {who}</span>
          {card.expires_on && (
            <span className={`small ${state === "ok" ? "muted" : "late"}`} style={{ display: "block" }}>
              {state === "expired" ? "Validade vencida em" : "Validade"} {shortExpiry(card.expires_on)}
            </span>
          )}
        </span>
        <span className="num">{money(card.amount_cents ?? 0)}</span>
      </button>
    </li>
  );
}
