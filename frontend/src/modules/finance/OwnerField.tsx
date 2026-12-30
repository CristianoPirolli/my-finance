import { useState } from "react";
import { Segments } from "@/shared/ui";
import { evenSplit, formatPercent, parsePercent } from "./summary";
import type { Person } from "./types";

const SHARED = "shared";
interface Part { user_id: string; basis_points: number }
interface Options {
  label?: string;
  /** Quem pode ser escolhido como dono. */
  people: Person[];
  /** Quem entra na divisão. */
  members: Person[];
  /** Dono sugerido, enquanto a pessoa não escolhe outro. */
  owner: string;
  /** Divisão atual, se já for dividido. */
  parts?: Part[] | null;
  canShare: boolean;
}

/** De quem é: de uma pessoa ou dividido, com a parte de cada um. */
export function useOwnerField({ label = "De quem", people, members, owner, parts: initial, canShare }: Options) {
  const even = () => evenSplit(members.map((m) => m.id));
  const asText = (parts: Part[]) => Object.fromEntries(parts.map((p) => [p.user_id, formatPercent(p.basis_points)]));
  const [picked, setPicked] = useState<string | null>(initial ? SHARED : null);
  const [percents, setPercents] = useState<Record<string, string>>(() => asText(initial ?? even()));

  const shareable = canShare && members.length > 1;
  const options = [
    ...people.map((p) => ({ value: p.id, label: p.me ? "Só meu" : `Só de ${p.name}` })),
    ...(shareable ? [{ value: SHARED, label: "Dividido" }] : []),
  ];
  const chosen = picked && options.some((o) => o.value === picked) ? picked : owner;
  const shared = chosen === SHARED;
  const parts = members.map((m) => ({ user_id: m.id, basis_points: parsePercent(percents[m.id] ?? "") }));
  const total = parts.reduce((sum, p) => sum + (p.basis_points ?? Number.NaN), 0);

  return {
    ready: !shared || total === 10000,
    owner: shared ? owner : chosen,
    parts: shared ? parts.map((p) => ({ user_id: p.user_id, basis_points: p.basis_points! })) : null,
    field: (
      <>
        {options.length > 1 && (
          <div className="field">
            <span>{label}</span>
            <Segments label={label} value={chosen} options={options} onChange={setPicked} />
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
