import type { CancelReason } from "@/content/cancel-reasons";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de «Plan y facturas» (PLANUI): /app/plan/, /app/plan/cambiar/ y /app/suscripcion/ (D-066: inglés primero, español de España).
 * Solo datos, sin imports de servidor, para que el flujo de baja (componente de cliente) lo reciba por props. Sin marcas de «próximamente»
 * (D-069) ni urgencia: la baja es una acción sobria, con la fecha exacta, y el tono no presiona.
 */
export interface PlanCopy {
  title: string;
  lead: string;
  /** Códigos de `?error=` que escriben las acciones (billing/actions.ts). */
  errors: Record<string, string>;
  /** Códigos de `?r=` (resultado de una acción). */
  results: {
    cancelledTitle: string;
    cancelled: (date: string) => string;
    cancelledNoDate: string;
    reactivatedTitle: string;
    reactivated: string;
    changedTitle: string;
    changed: string;
    pendingTitle: string;
    pending: string;
  };
  yourPlan: {
    title: string;
    free: string;
    control: string;
    empresa: string;
    statusActive: string;
    statusEnding: string;
    statusPastDue: string;
    statusUnpaid: string;
    statusTrialing: string;
    priceMonth: (price: string) => string;
    priceYear: (price: string) => string;
    vatNote: string;
    renews: (date: string) => string;
    endsOn: (date: string) => string;
    scheduledEnd: (date: string) => string;
    endsHelp: string;
    freeLead: string;
    sourceOverride: string;
    sourceEngagement: string;
    includes: string;
    pastDue: string;
    unpaid: string;
    reactivate: string;
    changeToYearly: string;
    portal: string;
    portalHelp: string;
  };
  usage: {
    title: string;
    lead: string;
    leadOpen: string;
    meters: { entities: string; seats: string; storage: string; imports: string };
    unlimited: string;
    noLimit: string;
    /** Nota única bajo la lista cuando el cobro está cerrado y no se aplica ningún tope. */
    noLimitNote: string;
    /** Tope 0 (p. ej. importaciones en Gratis): en vez de «0 de 0». */
    notIncluded: (plan: string) => string;
    of: (used: string, limit: string) => string;
    empty: string;
    unavailable: string;
  };
  plans: {
    title: string;
    lead: string;
    freeName: string;
    freeLead: string;
    controlName: string;
    controlLead: string;
    current: string;
    included: string;
    includedEngagement: string;
    periodLegend: string;
    monthly: (price: string) => string;
    yearly: (price: string) => string;
    saves: (amount: string) => string;
    plusVat: string;
    subscribe: string;
    subscribeHelp: string;
    goesToStripe: string;
    comparePlans: string;
    /** Gestión y Empresa: se contratan con presupuesto (formulario público), no desde aquí. */
    requestQuote: string;
    quoteHelp: string;
    youAreOnControl: string;
    cancelToFree: string;
  };
  cancel: {
    open: string;
    title: string;
    reasonLegend: string;
    reasons: Record<CancelReason, string>;
    commentLabel: string;
    commentHint: string;
    reasonRequired: string;
    next: string;
    keep: string;
    back: string;
    warningTitle: string;
    warning: string;
    accessUntil: (date: string) => string;
    accessUntilNoDate: string;
    alternativesTitle: string;
    altFreeLink: string;
    altFreeText: string;
    altHelpLink: string;
    altHelpText: string;
    altTemporary: string;
    confirm: string;
    helpSubject: string;
  };
  change: {
    title: string;
    lead: string;
    back: string;
    cardTitle: string;
    explain: string;
    dueTodayTitle: string;
    totalToday: string;
    base: string;
    vat: (pct: string | null) => string;
    total: string;
    detail: string;
    thenTitle: (every: string) => string;
    firstRenewal: (date: string) => string;
    estimated: string;
    vatAtPayment: string;
    confirm: (amount: string) => string;
    footnote: string;
    keepCurrent: string;
    noChangeTitle: string;
    problems: Record<string, string>;
    errors: Record<string, string>;
    everyYear: string;
    monthlyNote: string;
  };
  back: {
    title: string;
    activeTitle: string;
    active: string;
    confirmingTitle: string;
    confirming: string;
    checkAgain: string;
    cancelledTitle: string;
    cancelled: string;
    portalTitle: string;
    portal: string;
    toPlan: string;
    currentPlan: string;
  };
}

const en: PlanCopy = {
  title: "Plan and invoices",
  lead: "Your plan, what you have used, your next renewal and how to change or cancel. No lock-in.",
  errors: {
    "1": "We could not open that just now. Please try again in a few minutes.",
    reason: "Choose a reason to cancel.",
    rate: "Too many attempts in a short time. Please wait a few minutes and try again.",
    subscribed: "You already have a subscription. To change the billing period, use “Change to yearly” in Your plan.",
    price: "The price of this plan is being updated and we cannot charge it right now. Please try later or write to us.",
    unavailable: "This is not available right now. Please try later or write to us.",
    portal: "We could not open the Stripe portal. Please try again in a few minutes.",
    cancel: "We could not cancel the subscription. Check Your plan, then try again or write to us.",
    reactivate: "We could not reactivate the subscription. Check Your plan, then try again or write to us.",
    unconfirmed: "We could not confirm the change. Refresh this page in a moment to see how your subscription stands; please do not repeat it.",
    not_subscribed: "There is no active subscription to change.",
    not_cancellable: "This subscription cannot be managed from here. Write to us and we will sort it out.",
    staff_scheduled: "The end of this subscription was scheduled by our team, so it cannot be undone from here. Write to us and we will help.",
    "change-cancelling": "Your subscription is set to end: reactivate it before changing the billing period.",
    "change-not_subscribed": "There is no active subscription to change.",
    "change-same": "You are already billed yearly.",
    "change-price": "The price of this plan is being updated and we cannot charge it right now. Please try later or write to us.",
    "change-preview": "We could not work out the amount, so nothing has changed. Please try again in a few minutes.",
    "change-unavailable": "This change cannot be made here. Write to us and we will sort it out.",
  },
  results: {
    cancelledTitle: "Subscription cancelled",
    cancelled: (date) => `Your plan stays active until ${date}. You will not be charged again, and you can reactivate before that date.`,
    cancelledNoDate: "Your plan stays active until the end of the period you have paid for. You can reactivate before then.",
    reactivatedTitle: "Subscription reactivated",
    reactivated: "It will keep renewing as usual.",
    changedTitle: "Billing period changed",
    changed: "Your plan is now billed yearly. Stripe confirms the payment in a few seconds; reload if you do not see it yet.",
    pendingTitle: "Change being confirmed",
    pending: "We are still confirming the change. Refresh this page in a moment to see how your plan stands, and please do not repeat it.",
  },
  yourPlan: {
    title: "Your plan",
    free: "Free",
    control: "Control",
    empresa: "Enterprise",
    statusActive: "Active",
    statusEnding: "Ending",
    statusPastDue: "Payment failed",
    statusUnpaid: "Unpaid",
    statusTrialing: "Trial",
    priceMonth: (p) => `${p} a month`,
    priceYear: (p) => `${p} a year`,
    vatNote: "excluding VAT; VAT is added at checkout from your billing details",
    renews: (d) => `Renews on ${d}.`,
    endsOn: (d) => `Your plan stays active until ${d}, then moves to Free.`,
    scheduledEnd: (d) => `An end date is set for your plan: ${d}. Until then it stays active, then it moves to Free. Write to us if you want to change it.`,
    endsHelp: "You keep your data. You can reactivate any time before that date.",
    freeLead: "No cost and no card. You can subscribe to Control whenever it suits you, without a lock-in.",
    sourceOverride: "This plan is included in your account by European Commerce Compliance. It is not a paid subscription: you are not charged for it.",
    sourceEngagement: "Control is included with your engagement with European Commerce Compliance, for as long as the engagement is active. If it ends, your account returns to its own plan and you keep all your data.",
    includes: "What is included",
    pastDue: "We could not collect your last payment. Update your payment method in “Payment method and invoices” to keep your plan.",
    unpaid: "Your subscription is unpaid. Update your payment method to restore your plan.",
    reactivate: "Reactivate subscription",
    changeToYearly: "Change to yearly billing",
    portal: "Payment method and invoices",
    portalHelp: "Change your card, download invoices and review your billing details in Stripe’s secure portal.",
  },
  usage: {
    title: "Usage",
    lead: "What you have used of what your plan includes.",
    leadOpen: "What you are using in your account today.",
    meters: { entities: "Companies", seats: "Users", storage: "Storage", imports: "Sales imports this month" },
    unlimited: "no limit",
    noLimit: "no limit applied",
    noLimitNote: "No limits are applied to your account today.",
    notIncluded: (p) => `Not included in ${p}`,
    of: (u, l) => `${u} of ${l}`,
    empty: "Nothing to show yet.",
    unavailable: "We could not read your usage just now.",
  },
  plans: {
    title: "Plans",
    lead: "Prices exclude VAT; VAT and the total are shown before you pay.",
    freeName: "Free",
    freeLead: "To get started.",
    controlName: "Control",
    controlLead: "Self-managed compliance.",
    current: "Your current plan",
    included: "Included in your account",
    includedEngagement: "Control included with your engagement",
    periodLegend: "Billing period",
    monthly: (p) => `Monthly: ${p} + VAT`,
    yearly: (p) => `Yearly: ${p} + VAT`,
    saves: (a) => `saves ${a}`,
    plusVat: "+ VAT",
    subscribe: "Subscribe to Control",
    subscribeHelp: "You pay on Stripe’s secure page. You see the VAT and the total before you confirm.",
    goesToStripe: "Opens Stripe’s secure checkout.",
    comparePlans: "Compare all plans",
    requestQuote: "Request a quote",
    quoteHelp: "We prepare it for your company and countries. No commitment.",
    youAreOnControl: "You are on Control.",
    cancelToFree: "If you cancel, your account moves to Free at the end of the period you have paid for.",
  },
  cancel: {
    open: "Cancel subscription",
    title: "Cancel subscription",
    reasonLegend: "Tell us why you are leaving (it helps us improve)",
    reasons: {
      too_expensive: "It is too expensive",
      low_volume: "I sell too little to make the most of it",
      missing_feature: "A feature I need is missing",
      other_solution: "I am going to use another solution",
      temporary: "It is a pause: I will be back",
      technical: "I had a technical problem",
      other: "Another reason",
    },
    commentLabel: "Anything else you would like to tell us (optional)",
    commentHint: "Up to 500 characters.",
    reasonRequired: "Choose a reason to continue.",
    next: "Continue",
    keep: "Keep my plan",
    back: "Back",
    warningTitle: "You lose the paid features when the period ends",
    warning: "The subscription is cancelled at the end of the period you have already paid for: there is no partial refund and no further charge. Your data is kept and you move to the Free plan, with its limits.",
    accessUntil: (d) => `Your plan stays active until ${d}.`,
    accessUntilNoDate: "Your plan stays active until the end of the paid period.",
    alternativesTitle: "Before you go, this might help",
    altFreeLink: "Stay on the Free plan",
    altFreeText: "Cancelling takes you to Free automatically: you keep your account and your data, with Free limits, at no cost.",
    altHelpLink: "Tell us and we will look into it",
    altHelpText: "If something is not working or you need something specific, we would rather fix it with you.",
    altTemporary: "If you come back, your account and your data will still be here: you can subscribe again whenever you want.",
    confirm: "Cancel at the end of the period",
    helpSubject: "Help with my Control subscription",
  },
  change: {
    title: "Confirm billing change",
    lead: "Check what is charged and when, VAT included, before you confirm.",
    back: "Plan and invoices",
    cardTitle: "Control: monthly → yearly",
    explain: "The change is immediate: you pay today the difference, worked out by Stripe from the days you have left.",
    dueTodayTitle: "Charged today",
    totalToday: "Total to pay today",
    base: "Amount",
    vat: (p) => (p ? `VAT (${p} %)` : "VAT"),
    total: "Total",
    detail: "Proration detail",
    thenTitle: (e) => `Then, ${e}`,
    firstRenewal: (d) => `first renewal on ${d}`,
    estimated: "Estimated from the plan price: Stripe confirms the final amount when it charges.",
    vatAtPayment: "VAT is added by Stripe when it charges, from your billing details.",
    confirm: (a) => (a ? `Confirm and pay ${a}` : "Confirm and pay"),
    footnote: "If the payment fails, your plan does not change. The total includes VAT.",
    keepCurrent: "Go back without changing anything",
    noChangeTitle: "This change cannot be made",
    problems: {
      cancelling: "Your subscription is set to end: reactivate it before changing the billing period.",
      not_subscribed: "There is no active subscription to change.",
      same: "You are already billed yearly.",
      yearly_only: "Only the change from monthly to yearly is available here.",
      price: "The price of this plan is being updated and we cannot charge it right now. Please try later or write to us.",
      preview: "We could not work out the amount, so nothing has changed. Please try again in a few minutes.",
      unavailable: "This change cannot be made here. Write to us and we will sort it out.",
      rate: "Too many attempts in a short time. Please wait a few minutes and try again.",
    },
    errors: {
      amount_changed: "The amount has changed since you saw it. Check the new one and confirm again.",
      expired: "The calculation has expired. Check the updated amount and confirm again.",
      payment_failed: "We could not charge the amount to your payment method, so your plan has not changed. Update the payment method and try again.",
    },
    everyYear: "every year",
    monthlyNote: "To go back to monthly billing, cancel at the end of the period and subscribe again, or write to us.",
  },
  back: {
    title: "Your subscription",
    activeTitle: "Thank you: your plan is active",
    active: "Stripe confirmed the payment. You can use everything your plan includes.",
    confirmingTitle: "Thank you: we are confirming your payment",
    confirming: "Your plan updates as soon as Stripe confirms it, which usually takes a few seconds. If you do not see the change, check again in a minute.",
    checkAgain: "Check again",
    cancelledTitle: "Payment cancelled",
    cancelled: "Nothing was charged and your plan is unchanged.",
    portalTitle: "Back from the payment portal",
    portal: "Changes to your payment method or billing details apply straight away. Your plan is unchanged.",
    toPlan: "Go to Plan and invoices",
    currentPlan: "Your plan now",
  },
};

const es: PlanCopy = {
  title: "Plan y facturas",
  lead: "Tu plan, lo que llevas usado, la próxima renovación y cómo cambiar o cancelar. Sin permanencia.",
  errors: {
    "1": "No hemos podido abrirlo ahora. Inténtalo de nuevo en unos minutos.",
    reason: "Elige un motivo para cancelar.",
    rate: "Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.",
    subscribed: "Ya tienes una suscripción. Para cambiar el periodo de pago usa «Cambiar a pago anual» en Tu plan.",
    price: "El precio de este plan se está actualizando y no podemos cobrarlo ahora. Inténtalo más tarde o escríbenos.",
    unavailable: "Ahora mismo no está disponible. Inténtalo más tarde o escríbenos.",
    portal: "No hemos podido abrir el portal de Stripe. Inténtalo de nuevo en unos minutos.",
    cancel: "No hemos podido cancelar la suscripción. Mira Tu plan y vuelve a intentarlo o escríbenos.",
    reactivate: "No hemos podido reactivar la suscripción. Mira Tu plan y vuelve a intentarlo o escríbenos.",
    unconfirmed: "No hemos podido confirmar el cambio. Actualiza esta página en un momento para ver cómo está tu suscripción y no lo repitas.",
    not_subscribed: "No hay ninguna suscripción activa que cambiar.",
    not_cancellable: "Esta suscripción no se puede gestionar desde aquí. Escríbenos y lo resolvemos.",
    staff_scheduled: "El fin de esta suscripción lo programó nuestro equipo, así que no se puede deshacer desde aquí. Escríbenos y te ayudamos.",
    "change-cancelling": "Tu suscripción está programada para terminar: reactívala antes de cambiar el periodo de pago.",
    "change-not_subscribed": "No hay ninguna suscripción activa que cambiar.",
    "change-same": "Ya pagas por años.",
    "change-price": "El precio de este plan se está actualizando y no podemos cobrarlo ahora. Inténtalo más tarde o escríbenos.",
    "change-preview": "No hemos podido calcular el importe, así que no se cambia nada. Inténtalo de nuevo en unos minutos.",
    "change-unavailable": "Este cambio no se puede hacer desde aquí. Escríbenos y lo resolvemos.",
  },
  results: {
    cancelledTitle: "Suscripción cancelada",
    cancelled: (date) => `Tu plan sigue activo hasta el ${date}. No se te cobrará más y puedes reactivarla antes de esa fecha.`,
    cancelledNoDate: "Tu plan sigue activo hasta el final del periodo que ya has pagado. Puedes reactivarla antes.",
    reactivatedTitle: "Suscripción reactivada",
    reactivated: "Seguirá renovándose con normalidad.",
    changedTitle: "Periodo de pago cambiado",
    changed: "Tu plan se paga ahora por años. Stripe confirma el pago en unos segundos; recarga la página si aún no lo ves.",
    pendingTitle: "Cambio por confirmar",
    pending: "Aún estamos confirmando el cambio. Actualiza esta página en un momento para ver cómo está tu plan y no lo repitas.",
  },
  yourPlan: {
    title: "Tu plan",
    free: "Gratis",
    control: "Control",
    empresa: "Empresa",
    statusActive: "Activo",
    statusEnding: "Se cancela",
    statusPastDue: "Pago fallido",
    statusUnpaid: "Impagado",
    statusTrialing: "En prueba",
    priceMonth: (p) => `${p} al mes`,
    priceYear: (p) => `${p} al año`,
    vatNote: "sin IVA; el IVA se suma al pagar, según tus datos de facturación",
    renews: (d) => `Se renueva el ${d}.`,
    endsOn: (d) => `Tu plan sigue activo hasta el ${d} y después pasa a Gratis.`,
    scheduledEnd: (d) => `Tu plan tiene una fecha de fin: el ${d}. Hasta entonces sigue activo y después pasa a Gratis. Escríbenos si quieres cambiarla.`,
    endsHelp: "Conservas tus datos. Puedes reactivarlo cuando quieras antes de esa fecha.",
    freeLead: "Sin coste y sin tarjeta. Puedes contratar Control cuando te convenga, sin permanencia.",
    sourceOverride: "Este plan está incluido en tu cuenta por European Commerce Compliance. No es una suscripción de pago: no se te cobra nada por él.",
    sourceEngagement: "Control está incluido en tu encargo con European Commerce Compliance mientras el encargo siga activo. Si termina, tu cuenta vuelve a su propio plan y conservas todos tus datos.",
    includes: "Qué incluye",
    pastDue: "No hemos podido cobrar tu última cuota. Actualiza tu método de pago en «Método de pago y facturas» para no perder el plan.",
    unpaid: "Tu suscripción está impagada. Actualiza tu método de pago para recuperar el plan.",
    reactivate: "Reactivar suscripción",
    changeToYearly: "Cambiar a pago anual",
    portal: "Método de pago y facturas",
    portalHelp: "Cambia la tarjeta, descarga tus facturas y revisa tus datos de facturación en el portal seguro de Stripe.",
  },
  usage: {
    title: "Uso",
    lead: "Lo que llevas usado de lo que incluye tu plan.",
    leadOpen: "Lo que estás usando hoy en tu cuenta.",
    meters: { entities: "Empresas", seats: "Usuarios", storage: "Almacenamiento", imports: "Importaciones de ventas este mes" },
    unlimited: "sin límite",
    noLimit: "sin límite aplicado",
    noLimitNote: "Hoy no se aplica ningún límite a tu cuenta.",
    notIncluded: (p) => `No incluido en ${p}`,
    of: (u, l) => `${u} de ${l}`,
    empty: "Todavía no hay nada que mostrar.",
    unavailable: "No hemos podido leer tu uso ahora mismo.",
  },
  plans: {
    title: "Planes",
    lead: "Precios sin IVA; el IVA y el total se muestran antes de pagar.",
    freeName: "Gratis",
    freeLead: "Para empezar.",
    controlName: "Control",
    controlLead: "Cumplimiento autogestionado.",
    current: "Tu plan actual",
    included: "Incluido en tu cuenta",
    includedEngagement: "Control incluido en tu encargo",
    periodLegend: "Periodo de pago",
    monthly: (p) => `Mensual: ${p} + IVA`,
    yearly: (p) => `Anual: ${p} + IVA`,
    saves: (a) => `ahorras ${a}`,
    plusVat: "+ IVA",
    subscribe: "Contratar Control",
    subscribeHelp: "Pagas en la página segura de Stripe. Ves el IVA y el total antes de confirmar.",
    goesToStripe: "Abre el pago seguro de Stripe.",
    comparePlans: "Comparar todos los planes",
    requestQuote: "Pedir presupuesto",
    quoteHelp: "Lo preparamos según tu empresa y tus países. Sin compromiso.",
    youAreOnControl: "Estás en Control.",
    cancelToFree: "Si cancelas, tu cuenta pasa a Gratis al final del periodo que has pagado.",
  },
  cancel: {
    open: "Cancelar suscripción",
    title: "Cancelar suscripción",
    reasonLegend: "Cuéntanos por qué te vas (así mejoramos)",
    reasons: {
      too_expensive: "Es demasiado caro",
      low_volume: "Vendo poco y no lo aprovecho",
      missing_feature: "Me falta una función",
      other_solution: "Voy a usar otra solución",
      temporary: "Es una pausa: volveré",
      technical: "He tenido un problema técnico",
      other: "Otro motivo",
    },
    commentLabel: "Algo más que quieras contarnos (opcional)",
    commentHint: "Hasta 500 caracteres.",
    reasonRequired: "Elige un motivo para continuar.",
    next: "Continuar",
    keep: "Mantener mi plan",
    back: "Atrás",
    warningTitle: "Al terminar el periodo pierdes las funciones de pago",
    warning: "La suscripción se cancela al final del periodo que ya has pagado: no hay devolución parcial ni más cobros. Tus datos se conservan y pasas al plan Gratis, con sus límites.",
    accessUntil: (d) => `Tu plan sigue activo hasta el ${d}.`,
    accessUntilNoDate: "Tu plan sigue activo hasta el final del periodo pagado.",
    alternativesTitle: "Antes de irte, quizá te encaje esto",
    altFreeLink: "Quedarte en el plan Gratis",
    altFreeText: "Al cancelar pasas a Gratis automáticamente: conservas tu cuenta y tus datos, con los límites de Gratis y sin coste.",
    altHelpLink: "Cuéntanoslo y lo miramos",
    altHelpText: "Si algo no funciona o necesitas algo concreto, preferimos resolverlo contigo.",
    altTemporary: "Si vuelves, tu cuenta y tus datos seguirán aquí: podrás contratar de nuevo cuando quieras.",
    confirm: "Cancelar al final del periodo",
    helpSubject: "Ayuda con mi suscripción a Control",
  },
  change: {
    title: "Confirmar cambio de pago",
    lead: "Revisa lo que se cobra y cuándo, con el IVA, antes de confirmar.",
    back: "Plan y facturas",
    cardTitle: "Control: de mensual a anual",
    explain: "El cambio es inmediato: se cobra hoy la diferencia, calculada por Stripe según los días que te quedan.",
    dueTodayTitle: "Se cobra hoy",
    totalToday: "Total a pagar hoy",
    base: "Importe",
    vat: (p) => (p ? `IVA (${p} %)` : "IVA"),
    total: "Total",
    detail: "Detalle del prorrateo",
    thenTitle: (e) => `Después, ${e}`,
    firstRenewal: (d) => `primera renovación el ${d}`,
    estimated: "Estimado con el precio del plan: Stripe confirma el importe final al cobrar.",
    vatAtPayment: "Stripe suma el IVA al cobrar, según tus datos de facturación.",
    confirm: (a) => (a ? `Confirmar y pagar ${a}` : "Confirmar y pagar"),
    footnote: "Si el pago falla, tu plan no cambia. El total incluye el IVA.",
    keepCurrent: "Volver sin cambiar nada",
    noChangeTitle: "No se puede hacer el cambio",
    problems: {
      cancelling: "Tu suscripción está programada para terminar: reactívala antes de cambiar el periodo de pago.",
      not_subscribed: "No hay ninguna suscripción activa que cambiar.",
      same: "Ya pagas por años.",
      yearly_only: "Aquí solo está disponible el cambio de mensual a anual.",
      price: "El precio de este plan se está actualizando y no podemos cobrarlo ahora. Inténtalo más tarde o escríbenos.",
      preview: "No hemos podido calcular el importe, así que no se cambia nada. Inténtalo de nuevo en unos minutos.",
      unavailable: "Este cambio no se puede hacer desde aquí. Escríbenos y lo resolvemos.",
      rate: "Demasiados intentos en poco tiempo. Espera unos minutos y vuelve a intentarlo.",
    },
    errors: {
      amount_changed: "El importe ha cambiado desde que lo viste. Revisa el nuevo y confirma de nuevo.",
      expired: "El cálculo ha caducado. Revisa el importe actualizado y confirma de nuevo.",
      payment_failed: "No hemos podido cobrar el importe con tu método de pago, así que tu plan no ha cambiado. Actualiza el método de pago y vuelve a intentarlo.",
    },
    everyYear: "cada año",
    monthlyNote: "Para volver al pago mensual, cancela al final del periodo y contrata de nuevo, o escríbenos.",
  },
  back: {
    title: "Tu suscripción",
    activeTitle: "Gracias: tu plan está activo",
    active: "Stripe ha confirmado el pago. Ya puedes usar todo lo que incluye tu plan.",
    confirmingTitle: "Gracias: estamos confirmando tu pago",
    confirming: "Tu plan se actualiza en cuanto Stripe nos lo confirma, lo que suele tardar unos segundos. Si no ves el cambio, vuelve a comprobarlo en un minuto.",
    checkAgain: "Comprobar de nuevo",
    cancelledTitle: "Pago cancelado",
    cancelled: "No se ha cobrado nada y tu plan sigue igual.",
    portalTitle: "De vuelta del portal de pagos",
    portal: "Los cambios en tu método de pago o en tus datos de facturación se aplican de inmediato. Tu plan sigue igual.",
    toPlan: "Ir a Plan y facturas",
    currentPlan: "Tu plan ahora",
  },
};

export const planCopy = (lang: PlatformLang): PlanCopy => (lang === "es" ? es : en);

/**
 * Texto de un mapa por clave que viene de la URL (`?error=`): solo claves propias (F9). Con corchetes directos, `__proto__` o
 * `constructor` devuelven un objeto del prototipo (verdadero) que React no puede pintar y la página se rompe.
 */
export function pick<T>(map: Record<string, T>, key: string | undefined): T | undefined {
  return key !== undefined && Object.hasOwn(map, key) ? map[key] : undefined;
}
