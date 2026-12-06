'use client';

import {
  createContext,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  startTransition,
  type ReactNode,
} from 'react';
import type { ActionState } from './actions';
import { markSeenAction, saveWishesAction } from './actions';

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

// ---------- Avisos (toasts) ----------

interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'error';
}

const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts, { ...t, id }]);
    const ms = Math.min(15000, 3500 + t.text.length * 40);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), ms);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.kind}`}
            onClick={() => setToasts((ts) => ts.filter((x) => x.id !== t.id))}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Formulario genérico para server actions ----------

const PendingCtx = createContext(false);

export function ActionForm({
  action,
  hidden = {},
  confirm: confirmText,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: Action;
  hidden?: Record<string, string>;
  confirm?: string;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const toast = useContext(ToastCtx);
  const formRef = useRef<HTMLFormElement>(null);
  const [, formAction, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const res = await action(prev, fd);
    if (res?.error) toast({ text: res.error, kind: 'error' });
    else if (res?.message) toast({ text: res.message, kind: 'ok' });
    if (res?.ok && resetOnSuccess) formRef.current?.reset();
    return res;
  }, {} as ActionState);

  return (
    <form
      ref={formRef}
      className={className}
      onSubmit={(e) => {
        // Envío manual: evita que React reinicie el formulario (y borre lo escrito) cuando hay error.
        e.preventDefault();
        if (pending) return;
        if (confirmText && !window.confirm(confirmText)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <PendingCtx.Provider value={pending}>{children}</PendingCtx.Provider>
    </form>
  );
}

export function Submit({ children, className }: { children: ReactNode; className?: string }) {
  const pending = useContext(PendingCtx);
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? '…' : children}
    </button>
  );
}

// ---------- Copiar ----------

export function CopyButton({ text, label = 'Copiar link', className = 'btn small' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          window.prompt('Copia este link:', text);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? '¡Copiado!' : label}
    </button>
  );
}

// ---------- Registro de visita (solo con JS: evita que las vistas previas de WhatsApp cuenten) ----------

export function VisitTracker({ token }: { token: string }) {
  useEffect(() => {
    markSeenAction(token).catch(() => {});
  }, [token]);
  return null;
}

// ---------- Revelar ----------

export function Reveal({ children, label }: { children: ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  if (open) return <>{children}</>;
  return (
    <button type="button" className="btn primary big" onClick={() => setOpen(true)}>
      {label}
    </button>
  );
}

// ---------- Editor de sugerencias ----------

interface ItemDraft {
  key: number;
  text: string;
  url: string;
  price: string;
}

export function WishEditor({
  items,
  notes,
  hidden,
}: {
  items: { text: string; url: string; price: string }[];
  notes: string;
  hidden: Record<string, string>;
}) {
  const nextKey = useRef(items.length + 1);
  const [drafts, setDrafts] = useState<ItemDraft[]>(() =>
    items.length ? items.map((i, idx) => ({ ...i, key: idx })) : [{ key: 0, text: '', url: '', price: '' }],
  );

  const update = (key: number, field: keyof Omit<ItemDraft, 'key'>, value: string) =>
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, [field]: value } : d)));

  const payload = JSON.stringify(drafts.map(({ text, url, price }) => ({ text, url, price })));

  return (
    <ActionForm action={saveWishesAction} hidden={{ ...hidden, items: payload }} className="stack">
      <div className="wish-list">
        {drafts.map((d, idx) => (
          <div key={d.key} className="wish-row">
            <div className="wish-num">{idx + 1}</div>
            <div className="wish-fields">
              <input
                placeholder="¿Qué te gustaría? (ej. un libro de cocina)"
                value={d.text}
                maxLength={300}
                onChange={(e) => update(d.key, 'text', e.target.value)}
              />
              <input
                placeholder="Link (opcional), ej. https://tienda.cl/producto"
                value={d.url}
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                maxLength={1000}
                onChange={(e) => update(d.key, 'url', e.target.value)}
              />
              <input
                className="price"
                placeholder="Precio aprox. (opcional)"
                value={d.price}
                maxLength={60}
                onChange={(e) => update(d.key, 'price', e.target.value)}
              />
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Quitar sugerencia"
              onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      {drafts.length < 30 && (
        <button
          type="button"
          className="btn small ghost"
          onClick={() => setDrafts((ds) => [...ds, { key: nextKey.current++, text: '', url: '', price: '' }])}
        >
          + Agregar sugerencia
        </button>
      )}
      <label className="field">
        <span>Notas (tallas, gustos, cosas que no quieres…)</span>
        <textarea name="notes" rows={4} defaultValue={notes} maxLength={2000} />
      </label>
      <Submit className="btn primary">Guardar sugerencias</Submit>
    </ActionForm>
  );
}

// ---------- Selector de restricción (muestra "ambos sentidos" solo para "no le puede salir") ----------

export function RestrictionFields({ people }: { people: { id: string; name: string }[] }) {
  const [kind, setKind] = useState('forbid');
  return (
    <div className="restriction-form">
      <div className="row wrap">
        <select name="giverId" required defaultValue="">
          <option value="" disabled>
            Persona…
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="forbid">no le puede salir</option>
          <option value="must">le sale sí o sí</option>
        </select>
        <select name="receiverId" required defaultValue="">
          <option value="" disabled>
            Persona…
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      {kind === 'forbid' && (
        <label className="check">
          <input type="checkbox" name="bothWays" defaultChecked /> En ambos sentidos
        </label>
      )}
      <Submit className="btn">Agregar</Submit>
    </div>
  );
}

// ---------- Asignaciones ocultas para el admin ----------

const RevealCtx = createContext<{ revealed: boolean; setRevealed: (v: boolean) => void }>({
  revealed: false,
  setRevealed: () => {},
});

/** Las asignaciones parten ocultas. La elección se recuerda en esta pestaña (sessionStorage). */
export function AssignmentsProvider({ storageKey, children }: { storageKey: string; children: ReactNode }) {
  const [revealed, setState] = useState(false);
  const key = `reveal:${storageKey}`;
  useEffect(() => {
    if (sessionStorage.getItem(key) === '1') setState(true);
  }, [key]);
  const setRevealed = useCallback(
    (v: boolean) => {
      setState(v);
      if (v) sessionStorage.setItem(key, '1');
      else sessionStorage.removeItem(key);
    },
    [key],
  );
  return <RevealCtx.Provider value={{ revealed, setRevealed }}>{children}</RevealCtx.Provider>;
}

export function RevealToggle({ className = 'btn small' }: { className?: string }) {
  const { revealed, setRevealed } = useContext(RevealCtx);
  return (
    <button type="button" className={className} onClick={() => setRevealed(!revealed)}>
      {revealed ? '🙈 Ocultar asignaciones' : '👀 Mostrar asignaciones'}
    </button>
  );
}

/** Muestra `children` solo si las asignaciones están reveladas; si no, una franja censurada. */
export function Secret({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const { revealed } = useContext(RevealCtx);
  if (revealed) return <>{children}</>;
  return <>{fallback ?? <span className="censored" aria-label="Oculto">██████</span>}</>;
}
