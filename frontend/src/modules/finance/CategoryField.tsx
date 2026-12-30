import { useState } from "react";
import { Field } from "@/shared/ui";
import { addCategory, useCategories } from "./api";

const NEW = "\u0000nova";

/** Lista de categorias com a opção de criar uma na hora. Chame commit antes de salvar. */
export function useCategoryField(groupId: string | null, initial: string) {
  const [chosen, setChosen] = useState(initial);
  const [typed, setTyped] = useState("");
  const { data = [] } = useCategories(groupId);
  const name = chosen === NEW ? typed.trim() : chosen;
  const names = new Set(data.map((c) => c.name));
  if (chosen !== NEW) names.add(chosen);

  return {
    name,
    async commit() {
      const known = data.some((c) => c.name.toLowerCase() === name.toLowerCase());
      if (chosen === NEW && !known) await addCategory(groupId, name);
    },
    field: (
      <>
        <Field label="Categoria">
          <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {[...names].map((n) => <option key={n} value={n}>{n}</option>)}
            <option value={NEW}>Nova categoria…</option>
          </select>
        </Field>
        {chosen === NEW && <Field label="Nome da categoria"><input value={typed} maxLength={30} onChange={(e) => setTyped(e.target.value)} required /></Field>}
      </>
    ),
  };
}
