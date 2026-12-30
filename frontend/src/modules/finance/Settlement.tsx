import { useState } from "react";
import { money } from "@/shared/money";
import { type Month, monthName, shortDate, today } from "@/shared/month";
import { ConfirmButton, Sheet, useAction } from "@/shared/ui";
import { setPayer, settleUp, undoSettlement, useSettlement } from "./api";
import type { Debt, Person, Settlement } from "./types";

interface Props { groupId: string; month: Month; people: Person[] }

/** "Ana te deve", "Você deve a Ana" ou "Tudo certo com Ana". */
export function balanceText({ name, balance_cents }: Pick<Settlement, "name" | "balance_cents">): string {
  if (balance_cents === 0) return `Tudo certo com ${name}`;
  return balance_cents > 0 ? `${name} te deve` : `Você deve a ${name}`;
}

/** Quanto cada pessoa do grupo me deve, ou eu a ela, no mês. */
export function SettlementCard({ groupId, month, people }: Props) {
  const query = useSettlement(groupId, month);
  const [openId, setOpenId] = useState<string | null>(null);
  const data = query.data;
  if (!data) return query.error ? <p className="notice">Não deu para carregar o acerto do mês.</p> : null;
  if (data.people.length === 0 && data.waiting.length === 0) return null;
  const open = data.people.find((p) => p.id === openId);

  return (
    <section className="card" aria-labelledby="acerto">
      <h2 id="acerto">Acerto do mês</h2>
      {data.people.length > 0 && (
        <ul className="bills">
          {data.people.map((p) => (
            <li key={p.id}>
              <button type="button" className="bill" onClick={() => setOpenId(p.id)}>
                <span>
                  <span className="cut" style={{ display: "block" }}>{balanceText(p)}</span>
                  <span className="small muted">Ver a conta</span>
                </span>
                {p.balance_cents !== 0 && <strong className="num">{money(Math.abs(p.balance_cents))}</strong>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {data.waiting.length > 0 && (
        <p className="small muted">Entra na conta quando for marcado como pago: {data.waiting.join(", ")}.</p>
      )}
      {open && <SettlementSheet person={open} groupId={groupId} month={month} people={people} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function SettlementSheet({ person, groupId, month, people, onClose }: Props & { person: Settlement; onClose: () => void }) {
  const settle = useAction(() => settleUp(groupId, month, person.id, person.balance_cents), ["finance"]);
  const undo = useAction((id: string) => undoSettlement(id), ["finance"]);
  const change = useAction((debt: Debt, to: string) => setPayer(debt.series_id, month, debt.payer, to), ["finance"]);
  const busy = settle.busy || undo.busy || change.busy;
  const owed = person.balance_cents > 0;

  const list = (title: string, debts: Debt[]) => debts.length > 0 && (
    <section className="card">
      <h3>{title}</h3>
      <ul className="bills">
        {debts.map((debt) => (
          <li key={debt.id}>
            <div className="bill">
              <span>
                <span className="cut" style={{ display: "block" }}>{debt.name}</span>
                {debt.fixed
                  ? <span className="small muted">Parte de {money(debt.total_cents)}, no {debt.payer === person.id ? `cartão de ${person.name}` : "seu cartão"}</span>
                  : (
                    <label className="small muted payer">
                      Parte de {money(debt.total_cents)}, pago por
                      <select aria-label={`Quem pagou ${debt.name}`} value={debt.payer} disabled={busy} onChange={(e) => change.run(debt, e.target.value)}>
                        {people.filter((p) => p.active || p.id === debt.payer).map((p) => <option key={p.id} value={p.id}>{p.me ? "você" : p.name}</option>)}
                      </select>
                    </label>
                  )}
              </span>
              <span className="num">{money(Math.abs(debt.cents))}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <Sheet title={`Acerto de ${monthName(month)}`} onClose={onClose}>
      <div className="left">
        <span className="muted">{balanceText(person)}</span>
        <strong>{money(Math.abs(person.balance_cents))}</strong>
      </div>
      {person.balance_cents !== 0 && (
        <button type="button" className="btn block" disabled={busy} onClick={() => settle.run()}>
          {owed ? "Já recebi" : "Já paguei"}
        </button>
      )}
      {list(`${person.name} te deve`, person.lines.filter((l) => l.cents > 0))}
      {list(`Você deve a ${person.name}`, person.lines.filter((l) => l.cents < 0))}
      {person.payments.length > 0 && (
        <section className="card">
          <h3>Acertos feitos</h3>
          {person.payments.map((payment) => (
            <div key={payment.id} className="stack">
              <div className="row">
                <span>{payment.mine ? "Você pagou" : `${person.name} pagou`} em {shortDate(today(new Date(payment.created_at)))}</span>
                <span className="num">{money(payment.amount_cents)}</span>
              </div>
              <ConfirmButton label="Desfazer acerto" confirm="O valor volta a ficar em aberto para vocês dois." disabled={busy} onConfirm={() => undo.run(payment.id)} />
            </div>
          ))}
        </section>
      )}
      <p className="small muted">O acerto não muda a sobra do mês: a parte de cada um já foi descontada.</p>
    </Sheet>
  );
}
