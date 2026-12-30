import { useState } from "react";
import { money } from "@/shared/money";
import { type Month, monthName } from "@/shared/month";
import { Checkbox, MoneyInput, Sheet, useAction } from "@/shared/ui";
import { setCardBill, setItemPaid, setPaid } from "./api";
import type { Entry, Item } from "./types";

interface Props {
  entry: Entry;
  month: Month;
  onClose: () => void;
  onItem: (id?: string) => void;
  onEditCard: () => void;
}

const describe = (item: Item) =>
  [item.installments === null ? "Todo mês" : item.installments === 1 ? "À vista" : `Parcela ${item.number} de ${item.installments}`, item.category].join(", ");

/** Fatura de um mês: itens, parcelas e pagamento. */
export function BillSheet({ entry, month, onClose, onItem, onEditCard }: Props) {
  const [typing, setTyping] = useState(false);
  const [amount, setAmount] = useState(entry.typed_cents ?? 0);
  const saveTotal = useAction((value: number | null) => setCardBill(entry.series_id, month, value), ["finance"], () => setTyping(false));
  const payItem = useAction((id: string, paid: boolean) => setItemPaid(id, month, paid), ["finance"]);
  const payAll = useAction((paid: boolean) => setPaid(entry.series_id, month, paid), ["finance"]);
  const busy = payItem.busy || payAll.busy;
  const listed = entry.items.reduce((sum, item) => sum + item.cents, 0);
  const gap = entry.typed_cents === null ? 0 : entry.typed_cents - listed;
  const paid = entry.paid_at !== null;

  return (
    <Sheet title={`${entry.name}, fatura de ${monthName(month)}`} onClose={onClose}>
      <div className="left">
        <span className="muted">{entry.typed_cents !== null ? "Total informado" : "Soma dos itens"}{paid && ", paga"}</span>
        <strong>{money(entry.amount_cents ?? 0)}</strong>
      </div>
      {gap > 0 && entry.items.length > 0 && <p className="notice">Os itens somam {money(listed)}. Faltam {money(gap)} por detalhar.</p>}
      {gap < 0 && <p className="notice">Os itens somam {money(listed)}, {money(-gap)} a mais que o total informado.</p>}

      {entry.items.length === 0 ? <p className="muted">Nenhuma compra lançada nesta fatura.</p> : (
        <ul className="card bills" style={{ gap: 0 }}>
          {entry.items.map((item) => {
            const done = payItem.pending?.[0] === item.id ? payItem.pending[1] : payAll.pending?.[0] ?? item.paid;
            return (
              <li key={item.id}>
                <Checkbox label={`${item.name}: pago`} checked={done} disabled={busy || !entry.editable} onChange={(value) => payItem.run(item.id, value)} />
                <button type="button" className={`bill${done ? " paid" : ""}`} style={{ opacity: 1 }} disabled={!entry.editable} onClick={() => onItem(item.id)}>
                  <span>
                    <span className="cut" style={{ display: "block" }}>{item.name}</span>
                    <span className="small muted cut" style={{ display: "block" }}>{describe(item)}</span>
                  </span>
                  <span className="num">{money(item.cents)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {entry.editable && (
        <>
          <button type="button" className="btn block" onClick={() => onItem()}>Adicionar item</button>
          {entry.amount_cents !== null && (
            <button type="button" className="btn soft block" disabled={busy} onClick={() => payAll.run(!paid)}>{paid ? "Desfazer pagamento da fatura" : "Marcar fatura como paga"}</button>
          )}
          {typing ? (
            <form className="card" onSubmit={(e) => { e.preventDefault(); saveTotal.run(amount); }}>
              <MoneyInput label="Total da fatura" value={amount} onChange={setAmount} />
              <p className="small muted">Vale no lugar da soma dos itens. Útil quando você não quer lançar tudo.</p>
              <button className="btn block" disabled={saveTotal.busy}>Salvar total</button>
              {entry.typed_cents !== null && <button type="button" className="btn plain" disabled={saveTotal.busy} onClick={() => saveTotal.run(null)}>Voltar a usar a soma dos itens</button>}
            </form>
          ) : (
            <button type="button" className="btn plain" onClick={() => setTyping(true)}>{entry.typed_cents === null ? "Informar só o total" : "Mudar o total informado"}</button>
          )}
          <button type="button" className="btn plain" onClick={onEditCard}>Editar cartão</button>
        </>
      )}
    </Sheet>
  );
}
