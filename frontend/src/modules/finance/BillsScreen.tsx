import { useState } from "react";
import { money } from "@/shared/money";
import { type Month, shortDate } from "@/shared/month";
import { LoadState } from "@/shared/ui";
import { useOverview } from "./api";
import { CategoriesSheet } from "./CategoriesSheet";
import { EntrySheet } from "./EntrySheet";
import { MonthNav } from "./MonthNav";
import type { Entry } from "./types";

interface Props { groupId: string | null; month: Month; onMonth: (month: Month) => void }

const SECTIONS: { title: string; match: (e: Entry) => boolean }[] = [
  { title: "Salários", match: (e) => e.kind === "income" },
  { title: "Cartões", match: (e) => e.kind === "card" },
  { title: "Todo mês", match: (e) => e.kind === "expense" && e.recurring },
  { title: "Só neste mês", match: (e) => e.kind === "expense" && !e.recurring },
];

/** Cadastro: tudo o que existe no mês, por tipo. */
export function BillsScreen({ groupId, month, onMonth }: Props) {
  const query = useOverview(groupId, month);
  const [open, setOpen] = useState<Entry | "new" | "categories" | null>(null);
  const data = query.data;
  if (!data) return <div className="page"><MonthNav month={month} onChange={onMonth} /><LoadState error={query.error} retry={query.refetch} /></div>;

  const name = (id: string) => data.people.find((p) => p.id === id)?.name ?? "";
  return (
    <>
      <div className="page">
        <MonthNav month={month} onChange={onMonth} />
        {data.entries.length === 0 && <div className="empty"><h2>Nada cadastrado ainda</h2><p>Comece pelo salário e pelas contas que se repetem todo mês.</p></div>}
        {SECTIONS.map(({ title, match }) => {
          const entries = data.entries.filter(match);
          if (entries.length === 0) return null;
          return (
            <section key={title} className="card" aria-label={title}>
              <h2>{title}</h2>
              <ul className="bills">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" className="bill" style={{ opacity: 1 }} disabled={!entry.editable} onClick={() => setOpen(entry)}>
                      <span>
                        <span className="cut" style={{ display: "block" }}>{entry.name}</span>
                        <span className="small muted cut" style={{ display: "block" }}>
                          {[entry.recurring ? `Dia ${entry.due_day}` : shortDate(entry.due_date), entry.category, entry.group_id ? "Dividido" : name(entry.owner_id)].filter(Boolean).join(", ")}
                        </span>
                      </span>
                      {entry.amount_cents !== null && <span className="num">{money(entry.amount_cents)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <button type="button" className="btn soft" onClick={() => setOpen("categories")}>Categorias</button>
      </div>
      <button type="button" className="btn fab" onClick={() => setOpen("new")}>Adicionar</button>
      {open === "categories" && <CategoriesSheet groupId={groupId} onClose={() => setOpen(null)} />}
      {open === "new" && <EntrySheet month={month} groupId={groupId} people={data.people} onClose={() => setOpen(null)} />}
      {open !== null && typeof open === "object" && <EntrySheet entry={open} month={month} groupId={groupId} people={data.people} onClose={() => setOpen(null)} />}
    </>
  );
}
