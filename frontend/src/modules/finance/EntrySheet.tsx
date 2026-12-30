import { useState } from "react";
import { type Month, monthName, monthOf, today } from "@/shared/month";
import { ConfirmButton, Field, MoneyInput, Segments, Sheet, useAction, useToast } from "@/shared/ui";
import { saveEntry, saveItem, stopEntry } from "./api";
import { useCategoryField } from "./CategoryField";
import { useOwnerField } from "./OwnerField";
import { usePurchaseFields } from "./PurchaseFields";
import type { Entry, Person } from "./types";

const CASH = "cash";
const LABEL = { expense: "Gasto", income: "Salário" };

interface Props {
  entry?: Entry;
  month: Month;
  groupId: string | null;
  people: Person[];
  /** Cartões em que dá para lançar uma compra nova. */
  cards: Entry[];
  /** Cartão já escolhido, quando a pessoa vem da fatura. */
  cardId?: string;
  /** Repetição sugerida: contas se repetem, gastos do dia a dia não. */
  monthlyFirst?: boolean;
  onNewCard: () => void;
  onClose: () => void;
}

/** Dia sugerido: hoje no mês atual, dia 1 nos outros. */
const defaultDate = (month: Month) => (monthOf(today()) === month ? today() : month);

/** Lança ou edita um gasto ou salário. Gasto no cartão vira compra na fatura. */
export function EntrySheet({ entry, month, groupId, people, cards, cardId, monthlyFirst = false, onNewCard, onClose }: Props) {
  // Um gasto dividido só muda de divisão dentro do próprio grupo.
  const foreign = Boolean(entry?.group_id && entry.group_id !== groupId);
  const [kind, setKind] = useState<"expense" | "income">(entry?.kind === "income" ? "income" : "expense");
  const [name, setName] = useState(entry?.name ?? "");
  const [amount, setAmount] = useState(entry?.amount_cents ?? 0);
  const [method, setMethod] = useState(cardId ?? CASH);
  const [repeats, setRepeats] = useState<boolean | null>(entry?.recurring ?? null);
  const [day, setDay] = useState(entry?.due_day ?? 5);
  const [date, setDate] = useState(entry && !entry.recurring ? entry.due_date : defaultDate(month));
  const category = useCategoryField(groupId, entry?.category ?? "Outros");
  const owner = useOwnerField({ entry, people, groupId, canShare: kind !== "income" });
  const card = kind === "expense" && !entry ? cards.find((c) => c.id === method) : undefined;
  const purchase = usePurchaseFields(card, amount);
  const toast = useToast();

  const recurring = repeats ?? (kind === "income" || monthlyFirst);
  const ready = name.trim() !== "" && amount > 0 && (kind === "income" || category.name !== "")
    && (card ? purchase.ready : owner.ready && (recurring || date !== ""));

  const save = useAction(async () => {
    if (kind === "expense") await category.commit();
    if (card) {
      await saveItem(card.series_id, { name, category: category.name, amount_cents: amount, ...purchase.draft }, month);
      toast(`Compra lançada, a partir da fatura de ${monthName(purchase.first!)}.`);
      return;
    }
    await saveEntry({
      ...owner.draft, id: entry?.id, kind, name, amount_cents: amount,
      category: kind === "expense" ? category.name : null,
      due_day: recurring ? day : Number(date.slice(8, 10)),
      recurring,
    }, recurring ? month : monthOf(date));
  }, ["finance"], onClose);
  const stop = useAction(() => stopEntry(entry!.id, month), ["finance"], onClose);

  if (foreign) {
    return (
      <Sheet title={entry!.name} onClose={onClose}>
        <p>Este gasto é dividido em um grupo. Escolha o grupo no topo da tela para mudar.</p>
      </Sheet>
    );
  }

  return (
    <Sheet title={entry ? `Editar ${LABEL[kind].toLowerCase()}` : "Adicionar"} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (ready) save.run(); }}>
        {!entry && !cardId && (
          <Segments label="Tipo" value={kind} onChange={setKind} options={[{ value: "expense", label: "Gasto" }, { value: "income", label: "Salário" }]} />
        )}
        <Field label={kind === "income" ? "Nome" : "O que foi"}>
          <input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} required
            placeholder={kind === "income" ? "Salário" : "Mercado, internet, tênis"} />
        </Field>
        <MoneyInput label={!card ? "Valor" : purchase.monthly ? "Valor por mês" : "Valor total da compra"} value={amount} onChange={setAmount} />

        {kind === "expense" && !entry && (
          <div className="field">
            <span>Pago com</span>
            <Segments label="Pago com" value={card ? card.id : CASH} onChange={setMethod}
              options={[{ value: CASH, label: "Pix, débito ou dinheiro" }, ...cards.map((c) => ({ value: c.id, label: c.name }))]} />
            {cards.length === 0 && <button type="button" className="btn plain" onClick={onNewCard}>Pagou com cartão? Cadastre o cartão</button>}
          </div>
        )}

        {card ? purchase.fields : (
          <>
            <Segments label="Repetição" value={recurring ? "monthly" : "once"} onChange={(v) => setRepeats(v === "monthly")}
              options={[{ value: "once", label: "Só uma vez" }, { value: "monthly", label: "Todo mês" }]} />
            {recurring ? (
              <Field label={kind === "income" ? "Dia em que cai" : "Dia do vencimento"}>
                <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
                  {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                </select>
              </Field>
            ) : (
              <Field label={kind === "income" ? "Data" : "Data do gasto ou vencimento"}>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </Field>
            )}
          </>
        )}
        {kind === "expense" && category.field}
        {card
          ? <p className="small muted">{card.group_id ? `O ${card.name} é dividido, então esta compra também é.` : `Entra nos gastos de ${people.find((p) => p.id === card.owner_id)?.name ?? "quem tem o cartão"}.`}</p>
          : owner.field}

        {entry?.recurring && <p className="small muted">A mudança vale de {monthName(month)} em diante. Os meses anteriores ficam como estão.</p>}
        <button type="submit" className="btn block" disabled={!ready || save.busy}>Salvar</button>
        {entry && (
          <ConfirmButton label={entry.recurring ? "Encerrar" : "Apagar"} disabled={stop.busy} onConfirm={() => stop.run()}
            confirm={entry.recurring
              ? `${entry.name} deixa de aparecer de ${monthName(month)} em diante. Os meses anteriores continuam.`
              : `${entry.name} será apagado para sempre.`} />
        )}
      </form>
    </Sheet>
  );
}
