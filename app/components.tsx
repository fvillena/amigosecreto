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
import { buildRules, violations, type Restriction } from '@/lib/draw';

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

// Contexto del formulario: envío en curso y, si se siguen los cambios, el estado de guardado.
interface FormState {
  pending: boolean;
  tracked: boolean;
  dirty: boolean;
  status: 'idle' | 'saved' | 'error';
  message?: string;
}
const FormCtx = createContext<FormState>({ pending: false, tracked: false, dirty: false, status: 'idle' });

// Formularios con cambios sin guardar en la página (para avisar antes de salir).
const dirtyForms = new Set<symbol>();
let leaveGuardInstalled = false;
const LEAVE_TEXT = 'Tienes cambios sin guardar. ¿Salir de todas formas?';

function installLeaveGuard() {
  if (leaveGuardInstalled || typeof window === 'undefined') return;
  leaveGuardInstalled = true;
  window.addEventListener('beforeunload', (e) => {
    if (dirtyForms.size === 0) return;
    e.preventDefault();
    e.returnValue = '';
  });
  // Los links internos de Next no disparan beforeunload: se interceptan aquí.
  document.addEventListener(
    'click',
    (e) => {
      if (dirtyForms.size === 0 || e.defaultPrevented) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.getAttribute('href')?.startsWith('#')) return;
      if (!window.confirm(LEAVE_TEXT)) {
        e.preventDefault();
        e.stopPropagation();
      } else {
        dirtyForms.clear();
      }
    },
    true,
  );
}

function serialize(form: HTMLFormElement | FormData): string {
  const fd = form instanceof FormData ? form : new FormData(form);
  return JSON.stringify([...fd.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}

export function ActionForm({
  action,
  hidden = {},
  confirm: confirmText,
  children,
  className,
  resetOnSuccess = false,
  trackChanges = false,
  resetKey,
}: {
  action: Action;
  hidden?: Record<string, string>;
  confirm?: string;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  /** Muestra "cambios sin guardar / guardado / no se guardó" junto al botón y avisa antes de salir. */
  trackChanges?: boolean;
  /** Si cambia, lo que muestra el formulario pasa a ser el nuevo estado guardado. */
  resetKey?: string;
}) {
  const toast = useContext(ToastCtx);
  const formRef = useRef<HTMLFormElement>(null);
  const snapshot = useRef<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<FormState['status']>('idle');
  const [message, setMessage] = useState<string | undefined>();
  const [id] = useState(() => Symbol('form'));
  const justSaved = useRef(false);

  // Refs con el valor actual: recompute corre después de cada render y solo debe llamar a
  // setState cuando algo cambió de verdad (si no, provoca un ciclo infinito de renders).
  const dirtyRef = useRef(false);
  const statusRef = useRef<FormState['status']>('idle');
  dirtyRef.current = dirty;
  statusRef.current = status;

  const recompute = useCallback(() => {
    if (!trackChanges || !formRef.current || snapshot.current === null) return;
    const d = serialize(formRef.current) !== snapshot.current;
    if (d !== dirtyRef.current) {
      dirtyRef.current = d;
      setDirty(d);
    }
    if (d && statusRef.current === 'saved') {
      statusRef.current = 'idle';
      setStatus('idle');
    }
  }, [trackChanges]);

  // Estado inicial = lo guardado (y de nuevo cada vez que cambia resetKey).
  useEffect(() => {
    if (trackChanges && formRef.current) {
      snapshot.current = serialize(formRef.current);
      if (dirtyRef.current) setDirty(false);
      // Si lo guardado cambió por otra acción (ej. re-sorteo), el mensaje anterior ya no aplica.
      if (!justSaved.current && statusRef.current !== 'idle') setStatus('idle');
      justSaved.current = false;
    }
  }, [trackChanges, resetKey]);
  // Recalcular después de cada render (cubre campos ocultos que cambian con el estado).
  useEffect(() => {
    recompute();
  });
  // Aviso al salir si hay cambios sin guardar.
  useEffect(() => {
    if (!trackChanges) return;
    if (dirty) {
      installLeaveGuard();
      dirtyForms.add(id);
    } else dirtyForms.delete(id);
    return () => {
      dirtyForms.delete(id);
    };
  }, [dirty, trackChanges, id]);

  const [, formAction, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const res = await action(prev, fd);
    if (trackChanges) {
      if (res?.ok) {
        snapshot.current = serialize(fd);
        justSaved.current = true;
        setStatus('saved');
        setMessage(res.message);
        recompute();
      } else {
        setStatus('error');
        setMessage(res?.error);
      }
    } else if (res?.error) toast({ text: res.error, kind: 'error' });
    else if (res?.message) toast({ text: res.message, kind: 'ok' });
    if (res?.ok && resetOnSuccess) formRef.current?.reset();
    return res;
  }, {} as ActionState);

  return (
    <form
      ref={formRef}
      className={className}
      onInput={recompute}
      onChange={recompute}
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
      <FormCtx.Provider value={{ pending, tracked: trackChanges, dirty, status, message }}>{children}</FormCtx.Provider>
    </form>
  );
}

export function Submit({
  children,
  className,
  disabled = false,
  dirtyText = 'Cambios sin guardar',
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  /** Texto cuando hay cambios sin guardar (solo en formularios con trackChanges). */
  dirtyText?: string;
}) {
  const { pending, tracked, dirty, status, message } = useContext(FormCtx);
  const button = (
    <button type="submit" className={className} disabled={pending || disabled || (tracked && !dirty)}>
      {pending ? '…' : children}
    </button>
  );
  if (!tracked) return button;

  let state: ReactNode = null;
  if (pending) state = <span className="save-state muted">Guardando…</span>;
  else if (dirty && status === 'error')
    state = <span className="save-state error">✕ No se guardó: {message}</span>;
  else if (dirty) state = <span className="save-state dirty">● {dirtyText}</span>;
  else if (status === 'saved') state = <span className="save-state saved">✓ {message || 'Guardado'}</span>;

  return (
    <div className="save-row">
      {button}
      <span aria-live="polite">{state}</span>
    </div>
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
}

export function WishEditor({
  items,
  notes,
  hidden,
}: {
  items: { text: string; url: string }[];
  notes: string;
  hidden: Record<string, string>;
}) {
  const nextKey = useRef(items.length + 1);
  const [drafts, setDrafts] = useState<ItemDraft[]>(() =>
    items.length
      ? items.map((i, idx) => ({ key: idx, text: i.text, url: i.url }))
      : [{ key: 0, text: '', url: '' }],
  );

  const update = (key: number, field: keyof Omit<ItemDraft, 'key'>, value: string) =>
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, [field]: value } : d)));

  // Las filas vacías no se guardan, así que tampoco cuentan como cambio.
  const payload = JSON.stringify(
    drafts.filter((d) => d.text.trim() || d.url.trim()).map(({ text, url }) => ({ text, url })),
  );

  return (
    <ActionForm action={saveWishesAction} hidden={{ ...hidden, items: payload }} className="stack" trackChanges>
      <div className="wish-list">
        {drafts.map((d, idx) => (
          <div key={d.key} className="wish-row">
            <div className="wish-num">{idx + 1}</div>
            <div className="wish-fields">
              <input
                aria-label={`Sugerencia ${idx + 1}`}
                placeholder="¿Qué te gustaría? (ej. un libro de cocina)"
                value={d.text}
                maxLength={300}
                onChange={(e) => update(d.key, 'text', e.target.value)}
              />
              <input
                aria-label={`Link de la sugerencia ${idx + 1} (opcional)`}
                placeholder="Link (opcional), ej. https://tienda.cl/producto"
                value={d.url}
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                maxLength={1000}
                onChange={(e) => update(d.key, 'url', e.target.value)}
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
          onClick={() => setDrafts((ds) => [...ds, { key: nextKey.current++, text: '', url: '' }])}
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
        <select name="giverId" required defaultValue="" aria-label="Persona que regala">
          <option value="" disabled>
            Persona…
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de regla">
          <option value="forbid">no le puede salir</option>
          <option value="must">le sale sí o sí</option>
        </select>
        <select name="receiverId" required defaultValue="" aria-label="Persona que recibe">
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

type RevealState = {
  /** Todas las asignaciones visibles (botón "Mostrar asignaciones"). */
  revealed: boolean;
  setRevealed: (v: boolean) => void;
  /** Personas (quien regala) cuyo emparejamiento se reveló por separado. */
  shown: ReadonlySet<string>;
  toggleOne: (giverId: string) => void;
};

const RevealCtx = createContext<RevealState>({
  revealed: false,
  setRevealed: () => {},
  shown: new Set(),
  toggleOne: () => {},
});

/**
 * Las asignaciones parten ocultas. Se pueden mostrar todas o una por una. Lo revelado se recuerda
 * solo en esta pestaña (sessionStorage): al cerrarla vuelve a quedar todo oculto.
 */
export function AssignmentsProvider({ storageKey, children }: { storageKey: string; children: ReactNode }) {
  const [revealed, setState] = useState(false);
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const key = `reveal:${storageKey}`;
  const oneKey = `reveal-one:${storageKey}`;
  useEffect(() => {
    if (sessionStorage.getItem(key) === '1') setState(true);
    try {
      const ids: unknown = JSON.parse(sessionStorage.getItem(oneKey) ?? '[]');
      if (Array.isArray(ids)) setShown(new Set(ids.filter((x): x is string => typeof x === 'string')));
    } catch {
      sessionStorage.removeItem(oneKey);
    }
  }, [key, oneKey]);
  const saveShown = useCallback(
    (next: ReadonlySet<string>) => {
      setShown(next);
      if (next.size) sessionStorage.setItem(oneKey, JSON.stringify([...next]));
      else sessionStorage.removeItem(oneKey);
    },
    [oneKey],
  );
  const setRevealed = useCallback(
    (v: boolean) => {
      setState(v);
      if (v) sessionStorage.setItem(key, '1');
      else {
        sessionStorage.removeItem(key);
        // "Ocultar asignaciones" oculta todo, también lo revelado por separado.
        saveShown(new Set());
      }
    },
    [key, saveShown],
  );
  const toggleOne = useCallback(
    (giverId: string) => {
      const next = new Set(shown);
      if (next.has(giverId)) next.delete(giverId);
      else next.add(giverId);
      saveShown(next);
    },
    [shown, saveShown],
  );
  return (
    <RevealCtx.Provider value={{ revealed, setRevealed, shown, toggleOne }}>{children}</RevealCtx.Provider>
  );
}

export function RevealToggle({
  className = 'btn small',
  total,
  hint,
}: {
  className?: string;
  total?: number;
  /** Texto de ayuda bajo el botón, solo mientras no está todo revelado. */
  hint?: string;
}) {
  const { revealed, setRevealed, shown } = useContext(RevealCtx);
  let label = revealed ? '🙈 Ocultar asignaciones' : '👀 Mostrar asignaciones';
  if (!revealed && shown.size > 0) {
    label = total ? `👀 Mostrar todas (${shown.size} de ${total} visibles)` : '👀 Mostrar todas';
  }
  const button = (
    <button type="button" className={className} onClick={() => setRevealed(!revealed)}>
      {label}
    </button>
  );
  if (!hint || revealed) return button;
  return (
    <>
      {button}
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        {hint}
      </p>
    </>
  );
}

/**
 * Muestra `children` solo si las asignaciones están reveladas; si no, una franja censurada.
 * Con `giverId`, la franja es un botón que revela (u oculta) solo ese emparejamiento.
 */
export function Secret({
  children,
  fallback,
  giverId,
  giverName,
}: {
  children: ReactNode;
  fallback?: ReactNode;
  giverId?: string;
  giverName?: string;
}) {
  const { revealed, shown, toggleOne } = useContext(RevealCtx);
  if (revealed) return <>{children}</>;
  if (giverId) {
    const isShown = shown.has(giverId);
    const who = giverName ? ` ${giverName}` : '';
    return (
      <button
        type="button"
        className={`secret-toggle${isShown ? ' shown' : ''}`}
        onClick={() => toggleOne(giverId)}
        aria-pressed={isShown}
        aria-label={isShown ? undefined : `Mostrar a quién le regala${who}`}
        title={isShown ? 'Ocultar de nuevo' : 'Mostrar solo este'}
      >
        {isShown ? children : <span className="censored">██████</span>}
      </button>
    );
  }
  return <>{fallback ?? <span className="censored" aria-label="Oculto">██████</span>}</>;
}

// ---------- Edición manual de asignaciones ----------

export function AssignmentEditor({
  people,
  initial,
  restrictions,
  adminToken,
  action,
}: {
  people: { id: string; name: string }[];
  initial: Record<string, string>;
  restrictions: Restriction[];
  adminToken: string;
  action: Action;
}) {
  // Cuando cambia lo guardado (se guardó, se re-sorteó, se agregó alguien), la tabla lo refleja
  // en el mismo render, para que el formulario tome eso como el nuevo estado "guardado".
  const initialKey = JSON.stringify(initial);
  const [base, setBase] = useState(initialKey);
  const [draft, setDraft] = useState<Record<string, string>>(initial);
  const [note, setNote] = useState('');
  if (base !== initialKey) {
    setBase(initialKey);
    setDraft(initial);
    setNote('');
  }
  const nameOf = (id: string | undefined) => people.find((p) => p.id === id)?.name ?? '—';

  const change = (giver: string, receiver: string) => {
    const next = { ...draft, [giver]: receiver };
    const old = draft[giver];
    const other = people.find((p) => p.id !== giver && next[p.id] === receiver)?.id;
    let msg = '';
    if (other) {
      if (old && old !== other) {
        // Intercambio: quien tenía a `receiver` pasa a tener el anterior de `giver`.
        next[other] = old;
        msg = `Intercambio automático: ahora ${nameOf(other)} le regala a ${nameOf(old)}.`;
      } else {
        msg = `${nameOf(receiver)} quedó asignado/a a dos personas: corrige la asignación de ${nameOf(other)}.`;
      }
    }
    setDraft(next);
    setNote(msg);
  };

  // Problemas que impiden guardar: alguien sin regalar, sin recibir, o recibiendo de dos.
  const blocking: string[] = [];
  const receivedBy = new Map<string, string[]>();
  for (const p of people) {
    const r = draft[p.id];
    if (!r) blocking.push(`${p.name} no tiene a quién regalarle.`);
    else receivedBy.set(r, [...(receivedBy.get(r) ?? []), p.id]);
  }
  for (const p of people) {
    const g = receivedBy.get(p.id) ?? [];
    if (g.length === 0) blocking.push(`Nadie le regala a ${p.name}.`);
    if (g.length > 1) blocking.push(`${p.name} le sale a ${g.map(nameOf).join(' y ')}.`);
  }

  // Avisos de reglas (se puede guardar igual: el admin puede saltárselas).
  let warnings: string[] = [];
  if (blocking.length === 0) {
    const rr = buildRules(
      people.map((p) => p.id),
      restrictions,
      (id) => nameOf(id),
    );
    if (rr.ok) warnings = violations(rr.rules, new Map(Object.entries(draft)), (id) => nameOf(id));
  }

  const changed = people.filter((p) => draft[p.id] !== initial[p.id]);
  const dirty = changed.length > 0;
  const conflicted = new Set(
    people.filter((p) => draft[p.id] && (receivedBy.get(draft[p.id])?.length ?? 0) > 1).map((p) => p.id),
  );

  return (
    <ActionForm action={action} hidden={{ adminToken }} className="stack" trackChanges resetKey={initialKey}>
      <table className="assign-table">
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className={conflicted.has(p.id) ? 'conflict' : draft[p.id] !== initial[p.id] ? 'changed' : ''}>
              <td className="giver">{p.name}</td>
              <td className="arrow">→</td>
              <td>
                <select
                  name={`to_${p.id}`}
                  value={draft[p.id] ?? ''}
                  autoComplete="off"
                  aria-label={`A quién le regala ${p.name}`}
                  onChange={(e) => change(p.id, e.target.value)}
                >
                  <option value="" disabled>
                    —
                  </option>
                  {people
                    .filter((o) => o.id !== p.id)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {note && <p className="small muted">{note}</p>}
      {blocking.length > 0 && (
        <div className="notice error">
          No se puede guardar así:
          <ul>
            {blocking.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="notice">
          No cumple las reglas especiales (puedes guardar igual):
          <ul>
            {warnings.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="actions">
        <Submit
          className="btn primary"
          disabled={!dirty || blocking.length > 0}
          dirtyText={`Cambios sin guardar (${changed.length}): los participantes siguen viendo la asignación anterior`}
        >
          Guardar cambios
        </Submit>
        <button
          type="button"
          className="btn"
          disabled={!dirty}
          onClick={() => {
            setDraft(initial);
            setNote('');
          }}
        >
          Descartar cambios
        </button>
      </div>
    </ActionForm>
  );
}
