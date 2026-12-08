import type { ViesText } from "@/lib/vies/text";

/**
 * Textos en español del comprobador de NIF-IVA (D-097). Redacción conservadora: dice lo que devuelve el VIES y lo que la Agencia
 * Tributaria publica sobre el ROI, sin afirmar nada sobre la empresa consultada. «Servicio no disponible» nunca se presenta como «no
 * válido». El bloque del ROI queda pendiente de revisión jurídica (docs/LEGAL-REVIEW.md); no hay importes.
 */
export const viesEs: ViesText = {
  lang: "es",
  locale: "es-ES",
  form: {
    legend: "Número de IVA a comprobar",
    country: "País",
    number: "Número de IVA",
    numberHint: "Con o sin el prefijo del país. Los espacios, puntos y guiones se ignoran.",
    submit: "Comprobar en el VIES",
    submitting: "Consultando el VIES…",
    privacy: "El número se envía solo al servicio VIES de la Comisión Europea. Nosotros no lo guardamos.",
  },
  issues: {
    empty: "Escribe el número de IVA.",
    too_long: "El número es demasiado largo.",
    bad_characters: "Solo se admiten letras y cifras.",
    wrong_country_prefix: "El número empieza por el prefijo de otro país. Elige el país que corresponde.",
    bad_format: "El número no tiene la forma que usa ese país. Revisa que no falte ni sobre ningún carácter.",
  },
  apiErrors: {
    rate_limited: "Has hecho muchas consultas seguidas. Espera un minuto y vuelve a intentarlo.",
    forbidden: "No se ha podido hacer la consulta desde esta página. Recárgala e inténtalo de nuevo.",
    too_large: "Los datos enviados no son válidos.",
    bad_request: "Los datos enviados no son válidos.",
    network: "No hemos podido conectar con el servicio. Revisa tu conexión e inténtalo de nuevo.",
  },
  states: {
    valid: { title: "Activo en el VIES", text: "El VIES devuelve este número como válido en la fecha de la consulta." },
    invalid: {
      title: "No válido en el VIES",
      text: "El VIES no tiene este número como activo. Puede ser un error al escribirlo, o que la empresa no esté dada de alta para operar con IVA intracomunitario en su país.",
    },
    badInput: { title: "El VIES no acepta este número", text: "Revisa el país y el número. El VIES ha rechazado la forma del número." },
    unavailable: {
      title: "Servicio no disponible ahora",
      text: "No hemos podido obtener una respuesta del VIES. Esto no significa que el número no sea válido: no sabemos nada todavía.",
      retry: "Inténtalo de nuevo más tarde.",
      reasons: {
        member_state: "El Estado miembro al que se ha preguntado no responde en este momento.",
        timeout: "El VIES ha tardado demasiado en responder.",
        busy: "El VIES está recibiendo demasiadas consultas.",
        service: "El servicio de la Comisión Europea no está disponible.",
        network: "No hemos podido conectar con el VIES.",
        bad_response: "El VIES ha dado una respuesta que no podemos interpretar.",
      },
    },
  },
  data: { number: "Número consultado", name: "Nombre", address: "Dirección", date: "Fecha de la consulta", reference: "Referencia de la consulta", notProvided: "El VIES no facilita este dato" },
  guideTitle: "Cómo leer el resultado",
  disclaimer:
    "El resultado es el que devuelve el VIES en el momento de la consulta y no sustituye a una comunicación oficial. Cada Estado miembro decide qué datos cede: que falten el nombre o la dirección es normal.",
  roi: {
    title: "Si es un NIF español y sale «no válido»",
    intro: "Un NIF español solo figura como número de IVA intracomunitario en el VIES si la empresa está en el Registro de Operadores Intracomunitarios (ROI) de la Agencia Tributaria. Estas son las causas más habituales:",
    points: [
      "La empresa no está dada de alta en el ROI. Tener NIF o estar de alta en el IVA no basta: el alta en el ROI se pide con el modelo 036.",
      "El alta está pendiente. La Agencia Tributaria tiene un plazo máximo de tres meses para resolver. Si pasa ese plazo sin respuesta, la solicitud puede considerarse denegada: el silencio no concede el alta.",
      "La solicitud se ha denegado o la empresa ha sido dada de baja en el ROI, por ejemplo por no aportar lo que se pidió.",
      "Hay un error al escribir el NIF, o se ha elegido un país distinto del de la empresa.",
    ],
    outro: "Antes de vender o mover stock a otro país de la UE sin IVA, confirma el alta en la sede electrónica de la Agencia Tributaria. Este texto es orientativo.",
    links: [
      { label: "Cómo se pide el alta en el ROI, paso a paso", href: "/blog/alta-en-el-roi/" },
      { label: "Servicio de alta en el ROI, VIES, 349 e Intrastat", href: "/servicios/intrastat-roi-vies/" },
    ],
    sourceLabel: "Agencia Tributaria, guía del modelo 036: Registro de operadores intracomunitarios",
    sourceHref:
      "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html",
  },
};
