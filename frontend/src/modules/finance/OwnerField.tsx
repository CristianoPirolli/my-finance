import { useState } from "react";
import { Segments } from "@/shared/ui";
import { evenSplit, formatPercent, parsePercent } from "./summary";
import type { Entry, Person } from "./types";

const SHARED = "shared";
interface Options { entry?: Entry; people: Person[]; groupId: string | null; canShare?: boolean }

/** De quem é o lançamento: de uma pessoa ou dividido no grupo, com a parte de cada um. */
export function useOwnerField({ entry, people, groupId, canShare = true }: Options) {
  const members = people.filter((p) => p.active);
  const me = people.find((p) => p.me)!;
  const even = () => evenSplit(members.map((m) => m.id));
  const asText = (parts: { user_id: string; basis_points: number }[]) =>
    Object.fromEntries(parts.map((p) => [p.user_id, formatPercent(p.basis_points)]));

  const [chosen, setChosen] = useState(entry?.group_id ? SHARED : entry?.owner_id ?? me.id);
  const [percents, setPercents] = useState<Record<string, string>>(() => asText(entry?.group_id ? entry.shares : even()));

  const shareable = canShare && groupId !== null && members.length > 1;
  const shared = shareable && chosen === SHARED;
  const parts = members.map((m) => ({ user_id: m.id, basis_points: parsePercent(percents[m.id] ?? "") }));
  const total = parts.reduce((sum, p) => sum + (p.basis_points ?? Number.NaN), 0);
  const options = [
    ...members.filter((p) => p.editable).map((p) => ({ value: p.id, label: p.me ? "Só meu" : `Só de ${p.name}` })),
    ...(shareable ? [{ value: SHARED, label: "Dividido" }] : []),
  ];

  return {
    ready: !shared || total === 10000,
    draft: {
      owner_id: chosen === SHARED ? entry?.owner_id ?? me.id : chosen,
      group_id: shared ? groupId : null,
      shares: shared ? parts.map((p) => ({ user_id: p.user_id, basis_points: p.basis_points! })) : null,
    },
    field: (
      <>
        {options.length > 1 && (
          <div className="field">
            <span>De quem</span>
            <Segments label="De quem" value={shared || options.some((o) => o.value === chosen) ? chosen : me.id} options={options} onChange={setChosen} />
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
            <button type="button" className="btn plain" onClick={() => setPercents(asText(even()))}>Partes iguais</button>
          </div>
        )}
      </>
    ),
  };
}
