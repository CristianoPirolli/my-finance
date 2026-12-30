import { useState, type FormEvent } from "react";
import { Field } from "@/shared/ui";
import { signIn, signUp } from "./session";

export function AuthScreen() {
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    setBusy(true);
    setMessage(null);
    try {
      if (!creating) await signIn(text("email").trim(), text("password"));
      else if (!(await signUp(text("name").trim(), text("email").trim(), text("password")))) {
        setMessage({ text: "Conta criada. Confirme pelo link que enviamos ao seu e-mail.", error: false });
        setCreating(false);
      }
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form onSubmit={submit}>
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
        <h1>{creating ? "Criar conta" : "Nossas Contas"}</h1>
        <p className="muted">Veja quanto sobra no mês e divida a lista de compras.</p>
        {creating && <Field label="Seu nome"><input name="name" autoComplete="given-name" maxLength={40} required /></Field>}
        <Field label="E-mail"><input name="email" type="email" autoComplete="email" autoCapitalize="none" required /></Field>
        <Field label={creating ? "Senha, com 8 caracteres ou mais" : "Senha"}>
          <input name="password" type="password" minLength={creating ? 8 : undefined} autoComplete={creating ? "new-password" : "current-password"} required />
        </Field>
        {message && <p className={message.error ? "error" : "notice"} role="alert">{message.text}</p>}
        <button type="submit" className="btn block" disabled={busy}>{creating ? "Criar conta" : "Entrar"}</button>
        <button type="button" className="btn plain" onClick={() => { setCreating(!creating); setMessage(null); }}>
          {creating ? "Já tenho conta" : "Criar uma conta"}
        </button>
      </form>
    </main>
  );
}
