import { useState } from "react";
import { type Month, monthName, monthOf, today } from "@/shared/month";
import { ConfirmButton, Field, MoneyInput, Segments, Sheet, useAction } from "@/shared/ui";
import { addCategory, saveEntry, stopEntry, useCategories } from "./api";
import { evenSplit, formatPercent, parsePercent } from "./summary";
import type { Entry, Kind, Person } from "./types";

const SHARED = "shared";
const NEW_CATEGORY = "\u0000nova";
const KIND_LABEL: Record<Kind, string> = { expense: "Gasto", card: "Cartão", income: "Salário" };

interface Props {
  entry?: Entry;
  month: Month;
  groupId: string | null;
  people: Person[];
  onClose: () => void;
}

/** Dia sugerido: hoje no mês atual, dia 1 nos outros. */
const defaultDate = (month: Month) => (monthOf(today()) === month ? today() : month);

export function EntrySheet({ entry, month, groupId, people, onClose }: Props) {
  // Um gasto dividido só muda de divisão dentro do próprio grupo.
  const sharedGroup = entry?.group_id ?? groupId;
  const foreign = Boolean(entry?.group_id && entry.group_id !== groupId);
  const members = people.filter((p) => p.active);
  const me = people.find((p) => p.me)!;
  const canShare = sharedGroup !== null && members.length > 1 && !foreign;

  const [kind, setKind] = useState<Kind>(entry?.kind ?? "expense");
  const [name, setName] = useState(entry?.name ?? "");
  const [amount, setAmount] = useState(entry?.amount_cents ?? 0);
  const [category, setCategory] = useState(entry?.category ?? "Outros");
  const [newCategory, setNewCategory] = useState("");
  const [recurring, setRecurring] = useState(entry?.recurring ?? true);
  const [day, setDay] = useState(entry?.due_day ?? 5);
  const [date, setDate] = useState(entry && !entry.recurring ? entry.due_date : defaultDate(month));
  const [owner, setOwner] = useState(entry?.group_id ? SHARED : entry?.owner_id ?? me.id);
  const [percents, setPercents] = useState<Record<string, string>>(() => {
    const parts = entry?.group_id ? entry.shares : evenSplit(members.map((m) => m.id));
    return Object.fromEntries(parts.map((p) => [p.user_id, formatPercent(p.basis_points)]));
  });
  const categories = useCategories(groupId);

  const monthly = kind === "card" || recurring;
  const shared = kind !== "income" && owner === SHARED;
  const parts = members.map((m) => ({ user_id: m.id, basis_points: parsePercent(percents[m.id] ?? "") }));
  const total = parts.reduce((sum, p) => sum + (p.basis_points ?? NaN), 0);
  const typedCategory = category === NEW_CATEGORY ? newCategory.trim() : category;
  const ready = name.trim() !== "" && (kind === "card" || amount > 0) && (!shared || total === 10000)
    && (kind !== "expense" || typedCategory !== "") && (monthly || date !== "");

  const save = useAction(async () => {
    const known = categories.data?.some((c) => c.name.toLowerCase() === typedCategory.toLowerCase());
    if (kind === "expense" && category === NEW_CATEGORY && !known) await addCategory(groupId, typedCategory);
    await saveEntry({
      id: entry?.id,
      kind,
      name,
      owner_id: shared || owner === SHARED ? entry?.owner_id ?? me.id : owner,
      group_id: shared ? sharedGroup : null,
      amount_cents: kind === "card" ? null : amount,
      category: kind === "expense" ? typedCategory : null,
      due_day: monthly ? day : Number(date.slice(8, 10)),
      recurring: monthly,
      shares: shared ? parts.map((p) => ({ user_id: p.user_id, basis_points: p.basis_points! })) : null,
    }, monthly ? month : monthOf(date));
  }, ["finance"], onClose);
  const stop = useAction(() => stopEntry(entry!.id, month), ["finance"], onClose);

  if (foreign) {
    return (
      <Sheet title={entry!.name} onClose={onClose}>
        <p>Este gasto é dividido em um grupo. Escolha o grupo no topo da tela para mudar.</p>
      </Sheet>
    );
  }

  const names = new Set((categories.data ?? []).map((c) => c.name));
  if (category !== NEW_CATEGORY) names.add(category);
  const owners = [
    ...members.filter((p) => p.editable).map((p) => ({ value: p.id, label: p.me ? "Só meu" : `Só de ${p.name}` })),
    ...(canShare && kind !== "income" ? [{ value: SHARED, label: "Dividido" }] : []),
  ];

  return (
    <Sheet title={entry ? `Editar ${KIND_LABEL[kind].toLowerCase()}` : "Adicionar"} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (ready) save.run(); }}>
        {!entry && (
          <Segments label="Tipo" value={kind} onChange={(value) => { setKind(value); if (value === "income" && owner === SHARED) setOwner(me.id); }}
            options={(["expense", "card", "income"] as const).map((value) => ({ value, label: KIND_LABEL[value] }))} />
        )}
        <Field label="Nome">
          <input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} required
            placeholder={{ expense: "Internet", card: "Cartão do banco", income: "Salário" }[kind]} />
        </Field>
        {kind === "card"
          ? <p className="small muted">Você lança o total da fatura a cada mês. Não cadastre como gasto o que passou no cartão, para não descontar duas vezes.</p>
          : <MoneyInput label={kind === "income" ? "Valor" : "Preço"} value={amount} onChange={setAmount} />}

        {kind !== "card" && (
          <Segments label="Repetição" value={recurring ? "monthly" : "once"} onChange={(v) => setRecurring(v === "monthly")}
            options={[{ value: "monthly", label: "Todo mês" }, { value: "once", label: "Só uma vez" }]} />
        )}
        {monthly ? (
          <Field label={kind === "income" ? "Dia em que cai" : "Dia do vencimento"}>
            <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </Field>
        ) : (
          <Field label={kind === "income" ? "Data" : "Vencimento ou data da compra"}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        )}

        {kind === "expense" && (
          <Field label="Categoria">
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {[...names].map((n) => <option key={n} value={n}>{n}</option>)}
              <option value={NEW_CATEGORY}>Nova categoria…</option>
            </select>
          </Field>
        )}
        {kind === "expense" && category === NEW_CATEGORY && (
          <Field label="Nome da categoria"><input value={newCategory} maxLength={30} onChange={(e) => setNewCategory(e.target.value)} required /></Field>
        )}

        {owners.length > 1 && (
          <div className="field">
            <span>De quem</span>
            <Segments label="De quem" value={owner} options={owners} onChange={setOwner} />
          </div>
        )}
        {shared && (
          <div className="card">
            {members.map((m) => (
              <label key={m.id} className="row">
                <span className="cut">{m.name}</span>
                <span className="row" style={{ gap: 6 }}>
                  <input className="input num" style={{ width: 88, textAlign: "right" }} inputMode="decimal" aria-label={`Parte de ${m.name} em porcentagem`}
                    value={percents[m.id] ?? ""} onChange={(e) => setPercents({ ...percents, [m.id]: e.target.value })} />%
                </span>
              </label>
            ))}
            {total !== 10000 && <p className="error">{Number.isNaN(total) ? "Use só números, como 50 ou 33,34." : `A soma está em ${formatPercent(total)}%. Precisa dar 100%.`}</p>}
            <button type="button" className="btn plain" onClick={() => setPercents(Object.fromEntries(evenSplit(members.map((m) => m.id)).map((p) => [p.user_id, formatPercent(p.basis_points)])))}>Partes iguais</button>
          </div>
        )}

        {entry?.recurring && <p className="small muted">A mudança vale de {monthName(month)} em diante. Os meses anteriores ficam como estão.</p>}
        <button className="btn block" disabled={!ready || save.busy}>Salvar</button>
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
