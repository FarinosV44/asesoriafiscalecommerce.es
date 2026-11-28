"use client";

import { useState } from "react";

export function CopySnippet({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="bg-ink-900 text-cream-50 overflow-hidden rounded-[var(--radius-card)]">
      <div className="border-cream-50/15 flex items-center justify-between gap-3 border-b px-4 py-2">
        <span className="text-cream-200 text-sm">{label}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {}
          }}
          className="text-coral-500 text-sm font-semibold underline-offset-4 hover:underline"
        >
          <span aria-live="polite">{copied ? "Copiado" : "Copiar código"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-[0.8rem] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
