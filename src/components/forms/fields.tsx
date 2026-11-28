"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/icon";

export const inputClass =
  "block w-full rounded-xl border border-sand-500 bg-cream-50 px-4 py-3 text-base text-ink-900 placeholder:text-ink-500/70 focus:border-ink-900 focus:outline-none focus:ring-2 focus:ring-ink-900/15";

export function Field({ label, id, error, hint, children, optional, optionalText = "(opcional)" }: { label: string; id: string; error?: string; hint?: string; children: ReactNode; optional?: boolean; optionalText?: string }) {
  return (
    <div>
      <label htmlFor={id} className="text-ink-900 mb-1.5 block text-sm font-semibold">
        {label} {optional ? <span className="text-ink-500 font-normal">{optionalText}</span> : null}
      </label>
      {children}
      {hint && !error ? <p className="text-ink-500 mt-1 text-sm">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} className="text-danger-700 mt-1 text-sm font-medium">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type Opt = { code: string; label: string };

/** Chips seleccionables: radio (uno) o checkbox (varios). Accesibles con teclado. */
export function Chips({
  legend,
  options,
  value,
  onChange,
  multiple,
  columns,
  multipleHint = "· puedes marcar varias",
}: {
  legend: string;
  options: readonly Opt[];
  value: string[];
  onChange: (v: string[]) => void;
  multiple?: boolean;
  columns?: string;
  multipleHint?: string;
}) {
  const name = legend.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <fieldset>
      <legend className="text-ink-900 mb-2.5 text-sm font-semibold">
        {legend} {multiple ? <span className="text-ink-500 font-normal">{multipleHint}</span> : null}
      </legend>
      <div className={cn("flex flex-wrap gap-2", columns)}>
        {options.map((o) => {
          const on = value.includes(o.code);
          return (
            <label
              key={o.code}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border px-4 py-2 text-[0.93rem] transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink-900",
                on ? "border-ink-900 bg-ink-900 text-cream-50" : "border-sand-500 bg-cream-50 text-ink-900 hover:border-ink-900",
              )}
            >
              <input
                type={multiple ? "checkbox" : "radio"}
                name={name}
                className="sr-only"
                checked={on}
                onChange={() => onChange(multiple ? (on ? value.filter((v) => v !== o.code) : [...value, o.code]) : [o.code])}
              />
              {on ? <Icon name="check" className="size-4" /> : null}
              {o.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Check({ id, checked, onChange, children, error }: { id: string; checked: boolean; onChange: (v: boolean) => void; children: ReactNode; error?: string }) {
  return (
    <div>
      <label htmlFor={id} className="text-ink-700 flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-ink-900 mt-0.5 size-5 shrink-0" />
        <span>{children}</span>
      </label>
      {error ? <p className="text-danger-700 mt-1 ml-8 text-sm font-medium">{error}</p> : null}
    </div>
  );
}

/** Campo trampa invisible para bots. */
export function Honeypot({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
      <label>
        Web
        <input tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}
