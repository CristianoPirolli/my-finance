import { useState } from "react";
import { ConfirmButton, Field, LoadState, Sheet, useAction } from "@/shared/ui";
import { addCategory, changeCategory, useCategories } from "./api";
import type { Category } from "./types";

export function CategoriesSheet({ groupId, onClose }: { groupId: string | null; onClose: () => void }) {
  const query = useCategories(groupId);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const reset = () => { setEditing(null); setName(""); };
  const add = useAction(() => addCategory(groupId, name), ["finance"], reset);
  const change = useAction((id: string, value: string | null) => changeCategory(id, value), ["finance"], reset);

  if (editing) {
    return (
      <Sheet title="Editar categoria" onClose={reset}>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); change.run(editing.id, name); }}>
          <Field label="Nome"><input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} required /></Field>
          <button type="submit" className="btn block" disabled={!name.trim() || change.busy}>Salvar</button>
          <ConfirmButton label="Apagar" confirm={`Os gastos de ${editing.name} vão para Outros.`} disabled={change.busy} onConfirm={() => change.run(editing.id, null)} />
        </form>
      </Sheet>
    );
  }
  return (
    <Sheet title="Categorias" onClose={onClose}>
      {!query.data ? <LoadState error={query.error} retry={query.refetch} /> : (
        <ul className="card bills" style={{ gap: 0 }}>
          {query.data.map((c) => (
            <li key={c.id} className="row" style={{ minHeight: 48 }}>
              <span className="cut">{c.name}</span>
              {!c.fixed && <button type="button" className="btn plain" onClick={() => { setEditing(c); setName(c.name); }}>Editar</button>}
            </li>
          ))}
        </ul>
      )}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); add.run(); }}>
        <Field label="Nova categoria"><input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /></Field>
        <button type="submit" className="btn soft block" disabled={!name.trim() || add.busy}>Adicionar categoria</button>
      </form>
    </Sheet>
  );
}
