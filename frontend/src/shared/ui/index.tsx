import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { centsFromTyping, money } from "../money";
import { CheckIcon, CloseIcon } from "./icons";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === ref.current && onClose()}
    >
      <div className="sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}><CloseIcon /></button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function Segments<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ label, checked, disabled, onChange }: {
  label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <label className="check">
      <input type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span><CheckIcon /></span>
    </label>
  );
}

export function MoneyInput({ value, onChange, label }: { value: number; onChange: (cents: number) => void; label: string }) {
  return (
    <Field label={label}>
      <input className="num" inputMode="numeric" autoComplete="off" value={money(value)} onChange={(e) => onChange(centsFromTyping(e.target.value))} />
    </Field>
  );
}

/** Botão que pede um segundo toque antes de fazer algo sem volta. */
export function ConfirmButton({ label, confirm, onConfirm, disabled }: {
  label: string; confirm: string; onConfirm: () => void; disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return <button type="button" className="btn plain danger" disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  }
  return (
    <div className="stack">
      <p>{confirm}</p>
      <div className="two">
        <button type="button" className="btn soft" onClick={() => setAsking(false)}>Voltar</button>
        <button type="button" className="btn" style={{ background: "var(--danger)", color: "var(--bg)" }} disabled={disabled} onClick={onConfirm}>{label}</button>
      </div>
    </div>
  );
}

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 4000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      {message && <div className="toast" role="status">{message}</div>}
    </ToastContext>
  );
}

/** Faz uma gravação e atualiza as telas do módulo. O erro aparece no aviso. */
export function useAction<A extends unknown[]>(action: (...args: A) => Promise<unknown>, refresh: string[], onDone?: () => void) {
  const client = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (args: A) => action(...args),
    networkMode: "always",
    onSuccess: async () => {
      await Promise.all(refresh.map((key) => client.invalidateQueries({ queryKey: [key] })));
      onDone?.();
    },
    onError: (error) => toast(error.message),
  });
  return {
    run: (...args: A) => mutation.mutate(args),
    busy: mutation.isPending,
    /** O que está sendo gravado agora, para a tela já mostrar o resultado. */
    pending: mutation.isPending ? mutation.variables : null,
  };
}

export function LoadState({ error, retry }: { error: Error | null; retry: () => void }) {
  if (!error) return <p className="empty" role="status">Carregando…</p>;
  return (
    <div className="empty">
      <p>{error.message}</p>
      <button type="button" className="btn soft" onClick={retry}>Tentar de novo</button>
    </div>
  );
}
