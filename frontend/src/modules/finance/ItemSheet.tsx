import { useState } from "react";
import { money } from "@/shared/money";
import { addMonths, type Month, monthName } from "@/shared/month";
import { ConfirmButton, Field, MoneyInput, Segments, Sheet, useAction } from "@/shared/ui";
import { saveItem, stopItem } from "./api";
import { useCategoryField } from "./CategoryField";
import type { Entry, Item } from "./types";

type Mode = "once" | "split" | "monthly";
interface Props { card: Entry; item?: Item; month: Month; groupId: string | null; onClose: () => void }

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const withYear = (month: Month) => `${monthName(month)} de ${month.slice(0, 4)}`;

/** Compra no cartão: à vista, parcelada ou assinatura. */
export function ItemSheet({ card, item, month, groupId, onClose }: Props) {
  const [name, setName] = useState(item?.name ?? "");
  const [mode, setMode] = useState<Mode>(!item || item.installments === 1 ? "once" : item.installments === null ? "monthly" : "split");
  const [count, setCount] = useState(item?.installments && item.installments > 1 ? item.installments : 2);
  const [number, setNumber] = useState(item?.number ?? 1);
  const [amount, setAmount] = useState(item?.total_cents ?? 0);
  const [amountIs, setAmountIs] = useState<"total" | "installment">(item ? "total" : "installment");
  const category = useCategoryField(groupId, item?.category ?? "Outros");

  const split = mode === "split";
  const total = split && amountIs === "installment" ? amount * count : amount;
  const save = useAction(async () => {
    await category.commit();
    await saveItem(card.series_id, {
      id: item?.id, name, category: category.name, amount_cents: amount,
      amount_is: split ? amountIs : "total",
      installments: mode === "monthly" ? null : split ? count : 1,
      number: split ? number : 1,
    }, month);
  }, ["finance"], onClose);
  const stop = useAction(() => stopItem(item!.id, month), ["finance"], onClose);
  const ready = name.trim() !== "" && category.name !== "" && total >= (split ? count : 1);

  return (
    <Sheet title={item ? "Editar item" : `Novo item em ${card.name}`} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (ready) save.run(); }}>
        <Field label="O que foi"><input value={name} maxLength={60} autoComplete="off" placeholder="Tênis" onChange={(e) => setName(e.target.value)} required /></Field>
        <Segments label="Forma de pagamento" value={mode} onChange={setMode}
          options={[{ value: "once", label: "À vista" }, { value: "split", label: "Parcelado" }, { value: "monthly", label: "Todo mês" }]} />
        {split && (
          <>
            <div className="two">
              <Field label="Parcelas">
                <select value={count} onChange={(e) => { const n = Number(e.target.value); setCount(n); setNumber(Math.min(number, n)); }}>
                  {range(2, Math.max(48, count)).map((n) => <option key={n} value={n}>{n}x</option>)}
                </select>
              </Field>
              <Field label="Nesta fatura">
                <select value={number} onChange={(e) => setNumber(Number(e.target.value))}>
                  {range(1, count).map((n) => <option key={n} value={n}>{n}ª de {count}</option>)}
                </select>
              </Field>
            </div>
            <Segments label="O valor é" value={amountIs} onChange={setAmountIs}
              options={[{ value: "installment", label: "Valor da parcela" }, { value: "total", label: "Valor total" }]} />
          </>
        )}
        <MoneyInput label={split ? (amountIs === "installment" ? "Valor de cada parcela" : "Valor total da compra") : mode === "monthly" ? "Valor por mês" : "Valor"} value={amount} onChange={setAmount} />
        {split && ready && (
          <p className="notice">
            {count}x de {money(Math.floor(total / count))}, {money(total)} no total. A última cai em {withYear(addMonths(month, count - number))}.
          </p>
        )}
        {category.field}
        {item?.started_before && (
          <p className="small muted">{item.installments === null
            ? `A mudança vale de ${monthName(month)} em diante.`
            : "A mudança vale para todas as parcelas, inclusive as de faturas anteriores."}</p>
        )}
        <button className="btn block" disabled={!ready || save.busy}>Salvar</button>
        {item && (
          <ConfirmButton label={item.started_before ? "Encerrar" : "Apagar"} disabled={stop.busy} onConfirm={() => stop.run()}
            confirm={item.started_before
              ? `${item.name} sai da fatura de ${monthName(month)} e das próximas. As anteriores continuam.`
              : `${item.name} será apagado desta fatura${split || mode === "monthly" ? " e das próximas" : ""}.`} />
        )}
      </form>
    </Sheet>
  );
}
