"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { buttonClasses } from "./button";
import { Icon } from "./icon";

/**
 * Piezas de formulario con el mismo comportamiento en todo el sitio:
 * etiqueta visible, ayuda, error en línea enlazado con aria-describedby y aria-invalid,
 * foco visible y estados de carga y éxito. Sin librerías.
 */

/**
 * Textos fijos de los controles («(opcional)», mostrar contraseña, «Un momento…»). Por defecto, español (sitio público); la
 * plataforma (D-066) envuelve sus páginas en `FormLabelsProvider` con el idioma de la persona.
 */
export interface FormLabels {
  optional: string;
  showPassword: string;
  hidePassword: string;
  loading: string;
  choose: string;
}

const DEFAULT_LABELS: FormLabels = { optional: "(opcional)", showPassword: "Mostrar contraseña", hidePassword: "Ocultar contraseña", loading: "Un momento…", choose: "Elige una opción" };
const FormLabelsContext = createContext<FormLabels>(DEFAULT_LABELS);

export function FormLabelsProvider({ labels, children }: { labels: FormLabels; children: ReactNode }) {
  return <FormLabelsContext.Provider value={labels}>{children}</FormLabelsContext.Provider>;
}

export interface TextFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: string | null;
  hint?: ReactNode;
  type?: "text" | "email" | "password" | "tel" | "date";
  autoComplete?: string;
  inputMode?: "text" | "email" | "numeric" | "decimal" | "tel";
  required?: boolean;
  /** Muestra «(opcional)» junto a la etiqueta. */
  optional?: boolean;
  multiline?: boolean;
  rows?: number;
  maxLength?: number;
  name?: string;
  inputRef?: (el: HTMLInputElement | HTMLTextAreaElement | null) => void;
  /** Contenido bajo el campo que no es ayuda ni error (p. ej. la lista de requisitos de la contraseña). */
  extra?: ReactNode;
}

export function TextField({ label, value, onChange, onBlur, error, hint, type = "text", autoComplete, inputMode, optional, required = !optional, multiline, rows = 5, maxLength, name, inputRef, extra }: TextFieldProps) {
  const id = useId();
  const labels = useContext(FormLabelsContext);
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const [reveal, setReveal] = useState(false);
  const isPassword = type === "password";
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    name,
    value,
    required,
    maxLength,
    autoComplete,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": describedBy,
    onBlur,
    className: "form-input",
  };

  return (
    <div>
      <label htmlFor={id} className="form-label">
        {label}
        {optional && <span className="form-optional">{labels.optional}</span>}
      </label>
      {multiline ? (
        <textarea {...common} ref={inputRef as (el: HTMLTextAreaElement | null) => void} rows={rows} className="form-input resize-y py-3" onChange={(e) => onChange(e.target.value)} />
      ) : (
        <div className="relative">
          <input
            {...common}
            ref={inputRef as (el: HTMLInputElement | null) => void}
            type={isPassword && reveal ? "text" : type}
            inputMode={inputMode}
            className={`form-input ${isPassword ? "pr-14" : ""}`}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={type === "email" || isPassword ? false : undefined}
            autoCapitalize={type === "email" ? "none" : undefined}
          />
          {isPassword && (
            <button
              type="button"
              className="absolute inset-y-0 right-1 my-auto grid size-11 place-items-center rounded-md text-ink-700 hover:bg-cream-200 hover:text-ink-900"
              aria-pressed={reveal}
              aria-label={reveal ? labels.hidePassword : labels.showPassword}
              onClick={() => setReveal((v) => !v)}
            >
              <Icon name={reveal ? "eyeOff" : "eye"} className="size-5" />
            </button>
          )}
        </div>
      )}
      <FieldMessages hint={hint} hintId={hintId} error={error} errId={errId}>
        {extra}
      </FieldMessages>
    </div>
  );
}

/**
 * Ayuda, error y contenido extra de un campo en un solo bloque: así cada campo tiene como mucho tres hijos
 * (etiqueta, control y mensajes) y la regla de subcuadrícula de globals.css los nivela en formularios de dos columnas.
 */
function FieldMessages({ hint, hintId, error, errId, children }: { hint?: ReactNode; hintId: string; error?: string | null; errId: string; children?: ReactNode }) {
  if (!hint && !error && !children) return null;
  return (
    <div>
      {hint && (
        <p id={hintId} className="form-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="form-error">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {children}
    </div>
  );
}

export function CheckField({ label, checked, onChange, error, onBlur, inputRef, name, value }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; error?: string | null; onBlur?: () => void; inputRef?: (el: HTMLInputElement | null) => void; /** Con nombre, la casilla se envía en un formulario nativo (sin JavaScript): `name=value` si está marcada. */ name?: string; value?: string }) {
  const id = useId();
  const errId = `${id}-err`;
  return (
    <div>
      <label htmlFor={id} className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg py-2 text-[0.95rem]">
        <input
          id={id}
          ref={inputRef}
          type="checkbox"
          name={name}
          value={value}
          className="mt-0.5 size-5 shrink-0 accent-ink-900"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
        />
        <span>{label}</span>
      </label>
      <FieldMessages hint={undefined} hintId="" error={error} errId={errId} />
    </div>
  );
}

export function SelectField({ label, value, onChange, onBlur, options, error, hint, placeholder, optional, required = !optional, inputRef }: { label: string; value: string; onChange: (v: string) => void; onBlur?: () => void; options: Array<{ value: string; label: string }>; error?: string | null; hint?: ReactNode; placeholder?: string; optional?: boolean; required?: boolean; inputRef?: (el: HTMLSelectElement | null) => void }) {
  const id = useId();
  const labels = useContext(FormLabelsContext);
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className="form-label">
        {label}
        {optional && <span className="form-optional">{labels.optional}</span>}
      </label>
      <select id={id} ref={inputRef} className="form-input" value={value} required={required} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} aria-invalid={error ? true : undefined} aria-describedby={describedBy}>
        <option value="">{placeholder ?? labels.choose}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldMessages hint={hint} hintId={hintId} error={error} errId={errId} />
    </div>
  );
}

/** Aviso de error de todo el formulario (p. ej. credenciales incorrectas). */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex gap-3 rounded-card border border-danger-700/35 bg-danger-50 p-3.5 text-danger-700">
      <Icon name="alert" className="mt-0.5 size-5 shrink-0" />
      <p className="font-medium">{children}</p>
    </div>
  );
}

/** Estado de éxito: sustituye al formulario cuando se ha enviado. */
export function FormSuccess({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="rounded-card border border-success-700/30 bg-success-50 p-6 text-center sm:p-8">
      <span aria-hidden className="mx-auto grid size-12 place-items-center rounded-full bg-success-700 text-white">
        <Icon name="check" className="size-6" />
      </span>
      <p className="font-display mt-4 text-2xl font-semibold">{title}</p>
      <div className="mt-2 text-ink-700">{children}</div>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** `variant`: primary (coral) es la acción principal de la pantalla; en una pantalla con varios formularios, el resto va en secondary o ghost. */
export function SubmitButton({ loading, children, loadingLabel, variant, className = "w-full" }: { loading: boolean; children: ReactNode; loadingLabel?: string; variant?: "primary" | "secondary" | "ghost"; /** Ancho y alineación del botón; por defecto, ancho completo. */ className?: string }) {
  const labels = useContext(FormLabelsContext);
  return (
    // onMouseDown: el botón no roba el foco al campo, para que el error de «blur» no desplace el botón justo antes del clic.
    <button type="submit" className={buttonClasses({ variant, size: "lg", className })} disabled={loading} aria-busy={loading} onMouseDown={(e) => e.preventDefault()}>
      {loading && (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5 motion-safe:animate-spin">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.3" />
          <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
      {loading ? (loadingLabel ?? labels.loading) : children}
    </button>
  );
}
