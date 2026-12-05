import { LegalPage } from "@/components/layout/legal-page";
import { dpaDoc } from "@/content/legal/dpa";
import { legalPaths } from "@/content/legal/paths";
import { termsDoc } from "@/content/legal/terms";
import { LEGAL_DOCS_REVIEW_STATUS, legalUi, type LegalDocKey, type LegalLocale } from "@/content/legal/types";
import { TERMS_VERSION } from "@/content/site";

/** Texto de cada documento en el idioma pedido (el mismo que leen los tests). */
export const legalDocFor = (key: LegalDocKey, locale: LegalLocale) => (key === "terms" ? termsDoc : dpaDoc)[locale]();

/**
 * Página de un documento contractual de la plataforma (condiciones o encargo de tratamiento), en español o en inglés.
 * Sale dentro de `LegalPage` como el aviso legal. Con `LEGAL_DOCS_REVIEW_STATUS = "pending"` avisa arriba de que el texto
 * está pendiente del letrado y marca cada cláusula que lo necesita (también en el índice); con `approved` desaparecen los avisos.
 * `overflow-wrap:anywhere` evita que una URL larga ensanche la página a 320 px.
 */
export function LegalDocument({ docKey, locale }: { docKey: LegalDocKey; locale: LegalLocale }) {
  const doc = legalDocFor(docKey, locale);
  const ui = legalUi[locale];
  const pending = LEGAL_DOCS_REVIEW_STATUS === "pending";
  const other: LegalLocale = locale === "es" ? "en" : "es";
  const path = legalPaths[docKey][locale];
  const labels = { home: ui.home, homePath: locale === "en" ? "/en/" : "/", crumbs: ui.crumbs };
  return (
    <LegalPage title={doc.title} path={path} labels={labels}>
      <div className="grid gap-5 [overflow-wrap:anywhere]">
        <p className="text-lg">{doc.lead}</p>
        <p className="text-ink-500 text-sm">
          {ui.version}: {TERMS_VERSION} ·{" "}
          <a href={legalPaths[docKey][other]} hrefLang={other} lang={other} className="text-coral-700 font-semibold underline">
            {ui.otherLanguage}
          </a>
        </p>
        {pending ? (
          <p role="note" className="bg-cream-200 text-ink-700 rounded-xl p-4 text-sm">
            {ui.pendingNotice}
          </p>
        ) : null}
        <nav aria-label={ui.contents} className="border-sand-300 rounded-2xl border p-4">
          <p className="font-display text-ink-900 font-semibold">{ui.contents}</p>
          <ol className="mt-3 grid list-decimal gap-1.5 pl-5 text-sm">
            {doc.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="hover:text-ink-900 underline-offset-4 hover:underline">
                  {s.h2}
                </a>
                {pending && s.lawyer ? <span className="text-ink-500"> · {ui.tocPending}</span> : null}
              </li>
            ))}
          </ol>
        </nav>
        {doc.sections.map((s, i) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="grid scroll-mt-24 gap-3">
            <h2 id={`${s.id}-h`}>
              {i + 1}. {s.h2}
            </h2>
            {pending && s.lawyer ? (
              <p>
                <span className="border-sand-300 bg-cream-50 text-ink-700 inline-block rounded-full border px-3 py-1 text-xs font-semibold">{ui.chip}</span>
              </p>
            ) : null}
            {s.p?.map((x, j) => (
              <p key={j}>{x}</p>
            ))}
            {s.bullets ? (
              <ul className="grid gap-2">
                {s.bullets.map((x, j) => (
                  <li key={j}>{x}</li>
                ))}
              </ul>
            ) : null}
            {s.processors ? (
              <div role="list" className="grid gap-4">
                {s.processors.map((pr, j) => (
                  <div key={j} role="listitem" className="border-sand-300 bg-cream-50 rounded-2xl border p-4">
                    <h3 className="font-display text-ink-900 text-lg font-semibold">{pr.name}</h3>
                    <dl className="mt-3 grid gap-3 text-sm">
                      {(["purpose", "data", "region", "status"] as const).map((f) => (
                        <div key={f}>
                          <dt className="text-ink-900 font-semibold">{ui.processorFields[f]}</dt>
                          <dd className="mt-0.5">{pr[f]}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ))}
      </div>
    </LegalPage>
  );
}
