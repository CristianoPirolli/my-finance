import { useState } from "react";
import type { Month } from "@/shared/month";
import { BillSheet } from "./BillSheet";
import { CardSheet } from "./CardSheet";
import { EntrySheet } from "./EntrySheet";
import { PurchaseSheet } from "./PurchaseSheet";
import type { Entry, Overview } from "./types";

type Open =
  | { sheet: "add"; cardId?: string }
  | { sheet: "new-card" }
  | { sheet: "entry" | "card" | "bill"; id: string }
  | { sheet: "purchase"; id: string; itemId: string }
  | null;

/** As folhas que Mês e Contas abrem, e o caminho de volta entre elas. */
export function useFinanceSheets(data: Overview | undefined, month: Month, groupId: string | null, monthlyFirst: boolean) {
  const [open, setOpen] = useState<Open>(null);
  const actions = {
    add: () => setOpen({ sheet: "add" }),
    addCard: () => setOpen({ sheet: "new-card" }),
    show: (entry: Entry) => setOpen({ sheet: entry.kind === "card" ? "bill" : "entry", id: entry.id }),
  };
  if (!data || !open) return { ...actions, sheets: null };

  const close = () => setOpen(null);
  const shared = { month, groupId, people: data.people };
  const cards = data.entries.filter((e) => e.kind === "card" && e.editable);
  if (open.sheet === "new-card") return { ...actions, sheets: <CardSheet {...shared} onClose={close} /> };
  if (open.sheet === "add") {
    return { ...actions, sheets: (
      <EntrySheet {...shared} cards={cards} cardId={open.cardId} monthlyFirst={monthlyFirst} onNewCard={actions.addCard}
        onClose={() => setOpen(open.cardId ? { sheet: "bill", id: open.cardId } : null)} />
    ) };
  }

  // Sempre a versão atual: a fatura muda enquanto a folha está aberta.
  const entry = data.entries.find((e) => e.id === open.id);
  if (!entry) return { ...actions, sheets: null };
  const back = () => setOpen({ sheet: "bill", id: entry.id });
  const item = open.sheet === "purchase" ? entry.items.find((i) => i.id === open.itemId) : undefined;

  if (item) return { ...actions, sheets: <PurchaseSheet card={entry} item={item} {...shared} onClose={back} /> };
  if (open.sheet === "entry") return { ...actions, sheets: <EntrySheet {...shared} entry={entry} cards={cards} onNewCard={actions.addCard} onClose={close} /> };
  if (open.sheet === "card") return { ...actions, sheets: <CardSheet {...shared} card={entry} onClose={close} /> };
  return { ...actions, sheets: (
    <BillSheet entry={entry} month={month} people={data.people} onClose={close}
      onAdd={() => setOpen({ sheet: "add", cardId: entry.id })}
      onPurchase={(itemId) => setOpen({ sheet: "purchase", id: entry.id, itemId })}
      onEditCard={() => setOpen({ sheet: "card", id: entry.id })} />
  ) };
}
