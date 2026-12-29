import { useState } from "react";
import { type Month, monthName } from "@/shared/month";
import { MoneyInput, Sheet, useAction } from "@/shared/ui";
import { setCardBill } from "./api";
import type { Entry } from "./types";

/** Lança o total da fatura de um mês. */
export function BillSheet({ entry, month, onClose, onEditCard }: { entry: Entry; month: Month; onClose: () => void; onEditCard: () => void }) {
  const [amount, setAmount] = useState(entry.amount_cents ?? 0);
  const save = useAction((value: number | null) => setCardBill(entry.series_id, month, value), ["finance"], onClose);
  return (
    <Sheet title={`${entry.name} em ${monthName(month)}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save.run(amount); }}>
        <MoneyInput label="Total da fatura" value={amount} onChange={setAmount} />
        <button className="btn block" disabled={save.busy}>Salvar fatura</button>
        {entry.amount_cents !== null && <button type="button" className="btn plain" disabled={save.busy} onClick={() => save.run(null)}>Voltar para "falta lançar"</button>}
        <button type="button" className="btn plain" onClick={onEditCard}>Editar cartão</button>
      </form>
    </Sheet>
  );
}
