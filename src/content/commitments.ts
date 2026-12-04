/**
 * «Lo que nunca hacemos» de las portadas (/ y /en/): límites legales de docs/COMPETITIVE-FEATURES.md §4.4 contados al
 * cliente. Pendiente de revisión jurídica (docs/LEGAL-REVIEW.md, «Portada, U9»). Las dos versiones dicen lo mismo.
 */
export type Commitment = { title: string; text: string };

export const commitments: Record<"es" | "en", readonly Commitment[]> = {
  es: [
    {
      title: "Empezar un servicio solo porque has pagado",
      text: "Cada encargo se acepta antes por escrito. Si pagas y no lo aceptamos, te devolvemos el importe íntegro.",
    },
    {
      title: "Cobrar o adelantar tus impuestos",
      text: "El IVA lo pagas tú directamente a cada Administración. Te damos el importe, el plazo y las instrucciones de pago.",
    },
    {
      title: "Ocultarte quién presenta fuera de España",
      text: "Las declaraciones españolas las presentamos nosotros. Las de otros países, un colaborador local que te identificamos en el presupuesto antes de empezar.",
    },
    {
      title: "Decir que tu producto «es conforme»",
      text: "Revisamos la documentación, el etiquetado y las obligaciones del GPSR, pero no certificamos productos. Nuestro nombre solo figura como persona responsable tras evaluar tu producto, firmar el mandato y confirmar el seguro.",
    },
    {
      title: "Actuar como intermediario IOSS",
      text: "No lo hacemos. Si tu empresa está fuera de la UE y lo necesita, te coordinamos con uno.",
    },
    {
      title: "Inventarnos clientes o cifras",
      text: "No verás testimonios ni logotipos de escaparate. Las estimaciones de las herramientas son orientativas y llevan la versión de las reglas que las calculan.",
    },
  ],
  en: [
    {
      title: "Start work just because you have paid",
      text: "Every engagement is accepted in writing first. If you pay and we do not accept it, we refund the full amount.",
    },
    {
      title: "Collect or advance your taxes",
      text: "You pay VAT directly to each tax authority. We give you the amount, the deadline and the payment instructions.",
    },
    {
      title: "Keep you guessing about who files outside Spain",
      text: "We file your Spanish returns ourselves. Returns in other countries are filed by a local partner, named in your quote before we start.",
    },
    {
      title: "Tell you your product “is compliant”",
      text: "We review GPSR documentation, labelling and obligations, but we do not certify products. We only act as your responsible person after assessing your product, signing the mandate and confirming insurance cover.",
    },
    {
      title: "Act as an IOSS intermediary",
      text: "We don't. If your company is outside the EU and needs one, we coordinate with one for you.",
    },
    {
      title: "Invent clients or figures",
      text: "You won't find testimonials or showcase logos here. Our tools give guidance only and show the version of the rules behind each result.",
    },
  ],
};
