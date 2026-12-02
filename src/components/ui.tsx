'use client';

import { AlertCircle, Check, Eye, EyeOff, Lock, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { documentStatus, maskDocument } from '@/lib/document';
import { initials } from '@/lib/format';

// ============ CPF ou CNPJ ============
// Um campo só: identifica sozinho pelo que é digitado (letra ou mais de 11
// caracteres = CNPJ, inclusive o alfanumérico) e confere os dígitos verificadores.
export function DocumentInput({ value, onChange, placeholder = 'CPF ou CNPJ' }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  const status = documentStatus(value);
  const label = status.kind === 'cnpj' ? 'CNPJ' : 'CPF';
  return (
    <>
      <input
        className="input"
        value={value}
        onChange={(e) => onChange(maskDocument(e.target.value))}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        style={{ textTransform: 'uppercase' }}
        aria-invalid={status.complete && !status.valid}
      />
      {status.complete && (
        <small className={status.valid ? 'muted' : 'field-error'} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {status.valid ? <><Check size={13} />{label} válido</> : <><AlertCircle size={13} />{label} inválido: confira os números.</>}
        </small>
      )}
    </>
  );
}

// ============ Campo de senha ============
// Senha com o "olhinho" para mostrar ou esconder o que foi digitado.
// icon: cadeado à esquerda (telas de entrada e cadastro).
export function PasswordInput({ icon, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & { icon?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={`password-field${icon ? ' input-icon' : ''}`}>
      {icon && <Lock size={17} />}
      <input {...props} className="input" type={visible ? 'text' : 'password'} />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Esconder senha' : 'Mostrar senha'}
        aria-pressed={visible}
        title={visible ? 'Esconder senha' : 'Mostrar senha'}
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

// ============ Modal ============
export function Modal({ title, description, onClose, children, footer, wide }: {
  title: string; description?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Guarda o onClose mais recente sem reexecutar o efeito (o foco inicial só acontece uma vez).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('input:not([type=checkbox]), select, textarea')?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, []);

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal aria-label={title} ref={ref}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ============ Select com lista estilizada ============
// Substitui o <select> nativo quando a lista de opções precisa do visual do
// sistema. A lista abre num portal no <body> (o .modal rola e cortaria) e
// abre para cima quando não cabe embaixo. Teclado: setas, Enter, Esc.
export type SelectOption = { value: string; label: string; hint?: string; muted?: boolean };

export function SelectMenu({ value, options, onChange, placeholder = 'Escolha', ariaLabel, disabled, className, style }: {
  value: string; options: SelectOption[]; onChange: (value: string) => void; placeholder?: string; ariaLabel?: string;
  disabled?: boolean; className?: string; style?: CSSProperties;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const selected = options.find((o) => o.value === value);

  const place = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    // Abre para cima só se embaixo não cabe e em cima cabe mais.
    const up = below < 220 && above > below;
    // Botão estreito (filtro em chip): a lista fica com no mínimo 200px, sem sair da tela.
    const width = Math.min(Math.max(rect.width, 200), window.innerWidth - 16);
    setPos({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), width,
      ...(up ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      maxHeight: Math.min(280, up ? above : below),
    });
  }, []);

  function openMenu() {
    place();
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }
  function close(focus = true) {
    setOpen(false);
    if (focus) buttonRef.current?.focus();
  }
  function pick(option: SelectOption) {
    onChange(option.value);
    close();
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !listRef.current?.contains(target)) close(false);
    };
    // Rolou a página/modal ou mudou o tamanho: reposiciona junto do botão.
    const onMove = () => place();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, place]);

  // Mantém a opção ativa visível ao navegar pelo teclado.
  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function onKeyDown(e: ReactKeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openMenu(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close(false);
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (options[active]) pick(options[active]); }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`select select-menu-btn${open ? ' open' : ''}${className ? ` ${className}` : ''}`}
        style={style}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => { if (!disabled) { if (open) close(); else openMenu(); } }}
        onKeyDown={onKeyDown}
      >
        <span className={selected && !selected.muted ? '' : 'placeholder'}>{selected?.label ?? placeholder}</span>
      </button>
      {open && pos && createPortal(
        <div
          ref={listRef}
          className="select-menu"
          role="listbox"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
        >
          {options.map((o, i) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              data-index={i}
              className={`${i === active ? 'active' : ''}${o.muted ? ' muted' : ''}`}
              onMouseEnter={() => setActive(i)}
              // mousedown: escolhe antes do botão perder o foco.
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}
            >
              <span>
                {o.label}
                {o.hint && <small>{o.hint}</small>}
              </span>
              {o.value === value && <Check size={15} />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

// typeToConfirm: para ações que apagam muitos dados, o botão só libera depois
// que a pessoa digita esse texto (ex.: o nome da empresa).
export function ConfirmDialog({ title, message, confirmLabel = 'Confirmar', danger, busy, onConfirm, onClose, typeToConfirm }: {
  title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void;
  typeToConfirm?: string;
}) {
  const [typed, setTyped] = useState('');
  const locked = Boolean(typeToConfirm) && typed.trim().toLowerCase() !== typeToConfirm!.trim().toLowerCase();
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Voltar</button>
      <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy || locked}>
        {busy && <span className="spinner" />}{confirmLabel}
      </button>
    </>}>
      <p className="muted">{message}</p>
      {typeToConfirm && (
        <Field label={`Para confirmar, digite: ${typeToConfirm}`}>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
      )}
    </Modal>
  );
}

// ============ Campos ============
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: {
  checked: boolean; onChange: (value: boolean) => void; label: string; description?: ReactNode; disabled?: boolean;
}) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" />
      <span className="switch-text"><strong>{label}</strong>{description && <small>{description}</small>}</span>
    </label>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="form-error" role="alert"><AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />{message}</div>;
}

// ============ Diversos ============
// Com `src` (foto do Google) mostra a foto; sem ela, ou se não carregar, as iniciais.
export function Avatar({ name, size, inverse, src }: { name: string; size?: 'sm' | 'lg'; inverse?: boolean; src?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const photo = src && !failed;
  return (
    <span className={`avatar${size ? ` ${size}` : ''}${inverse && !photo ? ' inverse' : ''}${photo ? ' photo' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : initials(name)}
    </span>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = 'Carregando...' }: { label?: string }) {
  return <div className="loading-screen"><div className="row"><span className="spinner" /> {label}</div></div>;
}

export function PageHead({ eyebrow, title, text, actions }: { eyebrow?: string; title: string; text?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <div className="eyebrow" style={{ marginBottom: 10 }}>{eyebrow}</div>}
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {actions && <div className="row-wrap">{actions}</div>}
    </div>
  );
}

// ============ Toasts ============
type Toast = { id: number; text: string; error?: boolean };
const ToastContext = createContext<(text: string, error?: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, error?: boolean) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all, { id, text, error }]);
    setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), 3800);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.error ? ' error' : ''}`}>
            {t.error ? <AlertCircle size={17} /> : <Check size={17} />}{t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
