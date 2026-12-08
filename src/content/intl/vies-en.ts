import type { ViesText } from "@/lib/vies/text";

/**
 * English texts of the VAT number (VIES) checker (D-097). Only the /en/tools/ pages load this module (tests/unit/import-graph.test.ts).
 * Conservative wording: it says what VIES returns and what the Spanish Tax Agency publishes about the ROI, and nothing about the
 * company checked. "Service unavailable" is never shown as "invalid". The ROI block is pending legal review (docs/LEGAL-REVIEW.md).
 */
export const viesEn: ViesText = {
  lang: "en",
  locale: "en-GB",
  form: {
    legend: "VAT number to check",
    country: "Country",
    number: "VAT number",
    numberHint: "With or without the country prefix. Spaces, dots and dashes are ignored.",
    submit: "Check in VIES",
    submitting: "Checking VIES…",
    privacy: "The number is sent only to the European Commission's VIES service. We do not store it.",
  },
  issues: {
    empty: "Enter the VAT number.",
    too_long: "The number is too long.",
    bad_characters: "Only letters and digits are allowed.",
    wrong_country_prefix: "The number starts with the prefix of another country. Choose the matching country.",
    bad_format: "The number does not have the format that country uses. Check for a missing or extra character.",
  },
  apiErrors: {
    rate_limited: "You have made a lot of checks in a row. Wait a minute and try again.",
    forbidden: "The check could not be made from this page. Reload it and try again.",
    too_large: "The data sent is not valid.",
    bad_request: "The data sent is not valid.",
    network: "We could not reach the service. Check your connection and try again.",
  },
  states: {
    valid: { title: "Active in VIES", text: "VIES returns this number as valid on the date of the check." },
    invalid: {
      title: "Not valid in VIES",
      text: "VIES does not hold this number as active. It may be a typing error, or the company may not be registered for intra-EU VAT in its country.",
    },
    badInput: { title: "VIES does not accept this number", text: "Check the country and the number. VIES rejected the format of the number." },
    unavailable: {
      title: "Service unavailable right now",
      text: "We could not get an answer from VIES. This does not mean the number is invalid: we do not know yet.",
      retry: "Please try again later.",
      reasons: {
        member_state: "The Member State that was asked is not answering at the moment.",
        timeout: "VIES took too long to answer.",
        busy: "VIES is receiving too many requests.",
        service: "The European Commission's service is not available.",
        network: "We could not connect to VIES.",
        bad_response: "VIES gave an answer we cannot interpret.",
      },
    },
  },
  data: { number: "Number checked", name: "Name", address: "Address", date: "Date of the check", reference: "Consultation reference", notProvided: "VIES does not provide this" },
  guideTitle: "How to read the result",
  disclaimer:
    "The result is what VIES returns at the time of the check and does not replace an official communication. Each Member State decides which data it releases: a missing name or address is normal.",
  roi: {
    title: "If it is a Spanish NIF and the result is “not valid”",
    intro: "A Spanish tax ID only appears in VIES as an intra-EU VAT number if the company is in the Spanish Tax Agency's register of intra-Community operators (ROI). These are the usual causes:",
    points: [
      "The company is not registered in the ROI. Having a tax ID or being registered for VAT is not enough: ROI registration is requested with form 036.",
      "The registration is pending. The Tax Agency has up to three months to decide. If that period passes with no answer, the request may be treated as refused: silence does not grant the registration.",
      "The request was refused, or the company was removed from the ROI, for example for not providing what was asked for.",
      "The number was mistyped, or a country other than the company's was chosen.",
    ],
    outro: "Before you sell or move stock to another EU country without VAT, confirm the registration on the Spanish Tax Agency's electronic office. This text is a guide.",
    links: [{ label: "Spanish VAT registration for online sellers, including ROI and VIES", href: "/en/vat-registration-spain/" }],
    sourceLabel: "Spanish Tax Agency, form 036 guide: register of intra-Community operators (in Spanish)",
    sourceHref:
      "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html",
  },
};
