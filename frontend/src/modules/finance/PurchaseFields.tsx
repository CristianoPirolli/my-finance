import { useState } from "react";
import { money } from "@/shared/money";
import { addMonths, type Month, monthName, shortDate, today } from "@/shared/month";
import { Field } from "@/shared/ui";
import { billDueDate, defaultClosing, firstBill } from "./cards";
import type { Entry, Item } from "./types";

const MONTHLY = "monthly";
const withYear = (month: Month) => `${monthName(month)} de ${month.slice(0, 4)}`;

/** Quando foi a compra e em quantas vezes. O resto sai do fechamento do cartão. */
export function usePurchaseFields(card: Entry | undefined, total: number, item?: Item) {
  const [boughtOn, setBoughtOn] = useState(item ? item.bought_on ?? "" : today());
  const [times, setTimes] = useState(item ? String(item.installments ?? MONTHLY) : "1");
  // Só guarda a fatura quando a pessoa corrige a sugestão, e só para aquele cartão.
  const [choice, setChoice] = useState<{ card?: string; month: Month } | null>(item ? { card: card?.id, month: item.first_month } : null);
  const corrected = choice && choice.card === card?.id ? choice.month : null;

  const closing = card ? card.closing_day ?? defaultClosing(card.due_day) : 1;
  const suggested = card && boughtOn ? firstBill(boughtOn, card.due_day, closing) : null;
  const first = corrected ?? suggested;
  const monthly = times === MONTHLY;
  const count = monthly ? 1 : Number(times);
  const around = suggested ?? first;
  const bills = around ? [...new Set([-1, 0, 1, 2].map((n) => addMonths(around, n)).concat(first ?? []))].sort((a, b) => a.localeCompare(b)) : [];

  return {
    monthly,
    first,
    ready: first !== null && total >= count,
    draft: { bought_on: boughtOn || null, first_month: first, installments: monthly ? null : count },
    fields: card && (
      <>
        <div className="two">
          <Field label="Data da compra">
            <input type="date" value={boughtOn} max={addMonths(today().slice(0, 8) + "01", 12)} onChange={(e) => { setBoughtOn(e.target.value); setChoice(null); }} />
          </Field>
          <Field label="Parcelas">
            <select value={times} onChange={(e) => setTimes(e.target.value)}>
              <option value="1">À vista</option>
              {Array.from({ length: Math.max(48, count) - 1 }, (_, i) => <option key={i} value={i + 2}>{i + 2}x</option>)}
              <option value={MONTHLY}>Todo mês</option>
            </select>
          </Field>
        </div>
        {first && (
          <Field label={count > 1 ? "Primeira parcela na fatura de" : monthly ? "Começa na fatura de" : "Entra na fatura de"}>
            <select value={first} onChange={(e) => setChoice({ card: card.id, month: e.target.value })}>
              {bills.map((m) => <option key={m} value={m}>{withYear(m)}, vence {shortDate(billDueDate(m, card.due_day))}</option>)}
            </select>
          </Field>
        )}
        {first && total >= count && total > 0 && (
          <p className="notice">
            {monthly ? `${money(total)} em todas as faturas, a partir de ${withYear(first)}.`
              : count === 1 ? `${money(total)} na fatura de ${withYear(first)}.`
              : `${count}x de ${money(Math.floor(total / count))}, de ${withYear(first)} até ${withYear(addMonths(first, count - 1))}. As parcelas entram sozinhas em cada fatura.`}
          </p>
        )}
      </>
    ),
  };
}
