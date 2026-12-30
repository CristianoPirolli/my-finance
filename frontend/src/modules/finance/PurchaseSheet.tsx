import { useState } from "react";
import { type Month, monthName } from "@/shared/month";
import { ConfirmButton, Field, MoneyInput, Sheet, useAction } from "@/shared/ui";
import { deleteItem, saveItem, stopItem } from "./api";
import { useCategoryField } from "./CategoryField";
import { usePurchaseOwner } from "./entryOwner";
import { usePurchaseFields } from "./PurchaseFields";
import type { Entry, Item, Person } from "./types";

interface Props { card: Entry; item: Item; month: Month; groupId: string | null; people: Person[]; onClose: () => void }

/** Corrige ou apaga uma compra já lançada no cartão. */
export function PurchaseSheet({ card, item, month, groupId, people, onClose }: Props) {
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(item.total_cents);
  const category = useCategoryField(groupId, item.category);
  const purchase = usePurchaseFields(card, amount, item);
  const buyer = usePurchaseOwner({ card, item, people, groupId });
  const subscription = item.installments === null;

  const save = useAction(async () => {
    await category.commit();
    await saveItem(card.series_id, { id: item.id, name, category: category.name, amount_cents: amount, ...purchase.draft, ...buyer.draft }, month);
  }, ["finance"], onClose);
  const stop = useAction(() => stopItem(item.id, month), ["finance"], onClose);
  const remove = useAction(() => deleteItem(item.id, month), ["finance"], onClose);
  const busy = save.busy || stop.busy || remove.busy;
  const ready = name.trim() !== "" && category.name !== "" && amount > 0 && purchase.ready && buyer.ready;

  return (
    <Sheet title={`Compra no ${card.name}`} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (ready) save.run(); }}>
        <Field label="O que foi"><input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} required /></Field>
        <MoneyInput label={purchase.monthly ? "Valor por mês" : "Valor total da compra"} value={amount} onChange={setAmount} />
        {purchase.fields}
        {category.field}
        {buyer.field}
        {buyer.note && <p className="small muted">{buyer.note}</p>}
        {item.started_before && (
          <p className="small muted">{subscription ? `A mudança vale de ${monthName(month)} em diante.` : "A mudança vale para todas as parcelas."}</p>
        )}
        <button type="submit" className="btn block" disabled={!ready || busy}>Salvar</button>
        {item.started_before && item.last_month !== month && (
          <ConfirmButton label={subscription ? "Encerrar assinatura" : "Cancelar as próximas parcelas"} disabled={busy} onConfirm={() => stop.run()}
            confirm={`${item.name} sai da fatura de ${monthName(month)} e das próximas. As anteriores continuam.`} />
        )}
        <ConfirmButton label="Apagar compra" disabled={busy} onConfirm={() => remove.run()}
          confirm={`${item.name} some de todas as faturas, inclusive das anteriores.`} />
      </form>
    </Sheet>
  );
}
