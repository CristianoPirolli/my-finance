import { useState } from "react";
import { type Month, monthName, monthOf, today } from "@/shared/month";
import { ConfirmButton, Field, Sheet, useAction, useToast } from "@/shared/ui";
import { saveCard, stopEntry } from "./api";
import { defaultClosing } from "./cards";
import { useEntryOwner } from "./entryOwner";
import type { Entry, Person } from "./types";

interface Props { card?: Entry; month: Month; groupId: string | null; people: Person[]; onClose: () => void }

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

/** Cadastro do cartão. As compras são lançadas em Adicionar, escolhendo o cartão. */
export function CardSheet({ card, month, groupId, people, onClose }: Props) {
  const [name, setName] = useState(card?.name ?? "");
  const [due, setDue] = useState(card?.due_day ?? 10);
  const [closing, setClosing] = useState<number | null>(card?.closing_day ?? null);
  const [expMonth, setExpMonth] = useState(card?.expires_on?.slice(5, 7) ?? "");
  const [expYear, setExpYear] = useState(card?.expires_on?.slice(0, 4) ?? "");
  const owner = useEntryOwner({ entry: card, people, groupId });
  const toast = useToast();

  const thisYear = Number(today().slice(0, 4));
  const years = [...new Set([...Array.from({ length: 16 }, (_, i) => String(thisYear + i)), ...(expYear ? [expYear] : [])])].sort((a, b) => Number(a) - Number(b));
  const halfExpiry = (expMonth === "") !== (expYear === "");
  const ready = name.trim() !== "" && owner.ready && !halfExpiry;

  const save = useAction(async () => {
    // Cartão novo vale desde já, mesmo que a tela esteja num mês à frente.
    const current = monthOf(today());
    await saveCard({
      ...owner.draft, id: card?.id, name, due_day: due,
      closing_day: closing ?? defaultClosing(due),
      expires_on: expMonth && expYear ? `${expYear}-${expMonth}-01` : null,
    }, card || month < current ? month : current);
    if (!card) toast("Cartão cadastrado. Ao adicionar um gasto, escolha pagar com ele.");
  }, ["finance"], onClose);
  const stop = useAction(() => stopEntry(card!.id, month), ["finance"], onClose);

  return (
    <Sheet title={card ? "Editar cartão" : "Novo cartão"} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (ready) save.run(); }}>
        <Field label="Nome do cartão"><input value={name} maxLength={60} autoComplete="off" placeholder="Cartão do banco" onChange={(e) => setName(e.target.value)} required /></Field>
        <div className="two">
          <Field label="Vence todo dia">
            <select value={due} onChange={(e) => setDue(Number(e.target.value))}>{DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
          </Field>
          <Field label="Fecha todo dia">
            <select value={closing ?? defaultClosing(due)} onChange={(e) => setClosing(Number(e.target.value))}>{DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
          </Field>
        </div>
        <p className="small muted">Compra feita a partir do dia em que fecha vai para a fatura seguinte. O dia certo aparece na fatura ou no app do banco.</p>
        <div className="two">
          <Field label="Validade, mês">
            <select value={expMonth} onChange={(e) => setExpMonth(e.target.value)}><option value="">Mês</option>{MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          </Field>
          <Field label="Validade, ano">
            <select value={expYear} onChange={(e) => setExpYear(e.target.value)}><option value="">Ano</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
          </Field>
        </div>
        {halfExpiry && <p className="error">Escolha o mês e o ano da validade.</p>}
        {owner.field}
        {card && <p className="small muted">A mudança vale de {monthName(month)} em diante.</p>}
        <button type="submit" className="btn block" disabled={!ready || save.busy}>Salvar cartão</button>
        {card && (
          <ConfirmButton label="Encerrar cartão" disabled={stop.busy} onConfirm={() => stop.run()}
            confirm={`${card.name} sai de ${monthName(month)} em diante, com as parcelas que faltam. Os meses anteriores continuam.`} />
        )}
      </form>
    </Sheet>
  );
}
