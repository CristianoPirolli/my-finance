import { type CSSProperties, useState } from "react";
import { money } from "@/shared/money";
import { type Month, monthName, monthOf, today } from "@/shared/month";
import { LoadState, Segments } from "@/shared/ui";
import { useForecast } from "./api";
import { MonthNav } from "./MonthNav";
import { daysLeft, runningInstallments, usage } from "./panel";
import { peopleIn, resolveView, type Summary, summarize, TOGETHER } from "./summary";

const COUNT = 6;
interface Props { groupId: string | null; month: Month; onMonth: (month: Month) => void }

/** Quanto do salário já tem destino, agora e nos próximos meses. */
export function PanelScreen({ groupId, month, onMonth }: Props) {
  const now = monthOf(today());
  const [window, setWindow] = useState(now);
  const query = useForecast(groupId, window, COUNT);
  const [selected, setSelected] = useState<string | null>(null);

  // Mudar de mês só busca de novo quando sai dos seis que já estão na tela.
  function choose(next: Month) {
    const months = query.data?.map((o) => o.month) ?? [];
    if (!months.includes(next)) setWindow(next >= now && next < months.at(-1)! ? now : next);
    onMonth(next);
  }

  const nav = <MonthNav month={month} onChange={choose} />;
  const data = query.data?.find((o) => o.month === month);
  if (!query.data || !data) return <div className="page">{nav}<LoadState error={query.error} retry={query.refetch} /></div>;

  const active = data.people.filter((p) => p.active);
  const view = resolveView(data, selected);
  const hidden = view !== TOGETHER && !peopleIn(data, view)[0]!.visible;
  const summary = summarize(data, view);
  const forecast = query.data.map((o) => ({ month: o.month, summary: summarize(o, view) }));
  const running = runningInstallments(data, view);

  return (
    <div className="page">
      {nav}
      {active.length > 1 && (
        <Segments label="Ver de quem" value={view} onChange={setSelected}
          options={[...active.map((p) => ({ value: p.id, label: p.me ? "Você" : p.name })), { value: TOGETHER, label: "Juntos" }]} />
      )}
      {hidden ? <p className="notice">{peopleIn(data, view)[0]!.name} não mostra as próprias finanças neste grupo.</p> : (
        <>
          <Free summary={summary} month={month} />
          <Forecast rows={forecast} month={month} onMonth={choose} />
          {running.length > 0 && (
            <section className="card" aria-labelledby="parcelas">
              <div className="row"><h2 id="parcelas">Parcelas em andamento</h2><b className="num">{money(running.reduce((sum, i) => sum + i.remaining, 0))}</b></div>
              <p className="small muted">O que falta pagar, contando a fatura de {monthName(month)}.</p>
              <ul className="stack">
                {running.map((item) => (
                  <li key={item.id} className="stack" style={{ gap: 6 }}>
                    <div className="row">
                      <span><span className="cut" style={{ display: "block" }}>{item.name}</span>
                        <span className="small muted cut" style={{ display: "block" }}>{item.number} de {item.installments} no {item.card}, até {monthName(item.last_month!).slice(0, 3)}/{item.last_month!.slice(0, 4)}</span></span>
                      <span className="num">{money(item.remaining)}</span>
                    </div>
                    <div className="bar" aria-hidden="true"><i style={{ width: `${(item.number! / item.installments!) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Free({ summary, month }: { summary: Summary; month: Month }) {
  const { committed, percent } = usage(summary);
  const days = daysLeft(month, today());
  const red = summary.left < 0;
  const level = percent === null ? "" : percent > 100 ? " over" : percent >= 80 ? " high" : "";
  return (
    <section className="card" aria-label={`Resumo de ${monthName(month)}`}>
      <div className="left">
        <span className="muted">{red ? `No vermelho em ${monthName(month)}: falta` : `Livre para gastar em ${monthName(month)}`}</span>
        <strong className={red ? "danger" : undefined}>{money(Math.abs(summary.left))}</strong>
        {!red && days > 0 && summary.left > 0 && <span className="muted">Dá {money(Math.floor(summary.left / days))} por dia{monthOf(today()) === month && " até o fim do mês"}.</span>}
      </div>
      {percent === null ? <p className="notice">Cadastre o salário em Contas para ver quanto dele já está comprometido.</p> : (
        <div className="stack" style={{ gap: 6 }}>
          <div className={`meter${level}`} role="img" aria-label={`${percent}% do salário comprometido`}><i style={{ width: `${Math.min(100, percent)}%` }} /></div>
          <span className="small muted">{percent}% do salário já comprometido</span>
        </div>
      )}
      <div className="sums">
        <div><span>Salário</span><span className="num">{money(summary.income)}</span></div>
        <div><span>Contas e gastos</span><span className="num">{money(-(summary.shared + summary.own - summary.cards))}</span></div>
        <div><span>Cartões</span><span className="num">{money(-summary.cards)}</span></div>
        {summary.otherGroups > 0 && <div><span>Outros grupos</span><span className="num">{money(-summary.otherGroups)}</span></div>}
        <div><b>Total comprometido</b><b className="num">{money(-committed)}</b></div>
      </div>
      {summary.missing.length > 0 && <p className="notice">Ainda sem fatura: {summary.missing.join(", ")}. O valor livre pode diminuir.</p>}
      {summary.hidden.length > 0 && <p className="notice">Sem os dados de {summary.hidden.join(", ")}.</p>}
    </section>
  );
}

function Forecast({ rows, month, onMonth }: { rows: { month: Month; summary: Summary }[]; month: Month; onMonth: (month: Month) => void }) {
  const scale = Math.max(1, ...rows.map(({ summary }) => Math.max(summary.income, summary.income - summary.left)));
  const width = (cents: number): CSSProperties => ({ width: `${(cents / scale) * 100}%` });
  const hasIncome = rows.some(({ summary }) => summary.income > 0);
  return (
    <section className="card" aria-labelledby="previsao">
      <h2 id="previsao">Próximos meses</h2>
      <div className="legend-row small muted">
        <span><i className="key bills-key" />Contas</span>
        <span><i className="key cards-key" />Cartões</span>
        {hasIncome && <span><i className="key income-key" />Salário</span>}
        <span style={{ marginLeft: "auto" }}>Livre</span>
      </div>
      <ul>
        {rows.map(({ month: m, summary }) => {
          const { committed } = usage(summary);
          const bills = committed - summary.cards;
          const text = `${monthName(m)}: contas ${money(bills)}, cartões ${money(summary.cards)}, salário ${money(summary.income)}, ${summary.left < 0 ? "faltam" : "livre"} ${money(Math.abs(summary.left))}`;
          return (
            <li key={m}>
              <button type="button" className="forecast" aria-label={text} title={text} aria-pressed={m === month} onClick={() => onMonth(m)}>
                <span>{monthName(m).slice(0, 3)}</span>
                <span className="plot" aria-hidden="true">
                  {bills > 0 && <i className="bills-key" style={width(bills)} />}
                  {summary.cards > 0 && <i className="cards-key" style={width(summary.cards)} />}
                  {summary.income > 0 && <b style={{ left: `${(summary.income / scale) * 100}%` }} />}
                </span>
                <span className={`num${summary.left < 0 ? " danger" : ""}`}>{money(summary.left)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="small muted">Conta só o que já está cadastrado. Toque em um mês para ver os detalhes.</p>
    </section>
  );
}
