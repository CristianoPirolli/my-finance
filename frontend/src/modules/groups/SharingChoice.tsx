import type { Sharing } from "./api";

export const SHARING_LABEL: Record<Sharing, string> = {
  none: "Não mostra as finanças",
  view: "Mostra as finanças",
  edit: "Mostra e deixa editar",
};
const OPTIONS: { value: Sharing; title: string; detail: string }[] = [
  { value: "edit", title: "Ver e editar", detail: "O grupo vê seus salários e gastos próprios e pode mudar. Bom para casal." },
  { value: "view", title: "Só ver", detail: "O grupo vê, mas só você muda." },
  { value: "none", title: "Nada", detail: "O grupo vê só os gastos divididos. Bom para república." },
];

export function SharingChoice({ value, onChange }: { value: Sharing | null; onChange: (value: Sharing) => void }) {
  return (
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="legend" style={{ padding: "0 0 8px" }}>O que este grupo vê das suas finanças?</legend>
      {OPTIONS.map((option) => (
        <label key={option.value} className="choice">
          <input type="radio" name="sharing" checked={value === option.value} onChange={() => onChange(option.value)} />
          <span><b>{option.title}</b><br /><span className="small muted">{option.detail}</span></span>
        </label>
      ))}
    </fieldset>
  );
}
