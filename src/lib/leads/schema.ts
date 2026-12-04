import { z } from "zod";
import { channels, establishments, markets, serviceOptions, situations, volumes } from "@/content/catalog";
import { countryCodes, needCodes } from "@/content/intl/ui";

const codes = <T extends readonly { code: string }[]>(list: T) =>
  z.enum(list.map((i) => i.code) as [T[number]["code"], ...T[number]["code"][]]);

const text = (max: number) => z.string().trim().max(max);

export const leadSchema = z.object({
  /** `notify`: aviso de apertura de la plataforma (portada), sin urgencia ni llamada. */
  funnel: z.enum(["quick", "tool", "express", "intl", "notify"]),
  /** Idioma de la página desde la que se envía (#40). */
  locale: z.enum(["es", "en", "fr", "de", "it", "nl"]).default("es"),
  name: text(120).min(2, "Indica tu nombre"),
  email: z.email("Revisa el correo electrónico").max(160).optional().or(z.literal("")),
  phone: text(40).regex(/^[+\d\s().-]*$/, "Revisa el teléfono").optional().or(z.literal("")),
  company: text(160).optional(),
  message: text(2000).optional(),
  establishment: codes(establishments).optional(),
  markets: z.array(codes(markets)).max(20).default([]),
  channels: z.array(codes(channels)).max(12).default([]),
  services: z.array(codes(serviceOptions)).max(12).default([]),
  situation: codes(situations).optional(),
  volume: codes(volumes).optional(),
  urgent: z.boolean().default(false),
  tool: z
    .object({
      slug: text(80),
      rulesVersion: text(40),
      findings: z.array(z.object({ level: text(20), area: text(20), title: text(200) })).max(60),
    })
    .optional(),
  /** Datos del embudo internacional: solo códigos y textos cortos, sin documentos. */
  intl: z
    .object({
      country: z.enum(countryCodes).optional(),
      role: z.enum(["manufacturer", "importer", "seller", "other"]).optional(),
      channels: z.array(z.enum(["amazon", "shop", "marketplaces", "b2b"])).max(4).default([]),
      needs: z.array(z.enum(needCodes)).max(8).default([]),
      product: text(200).optional(),
      sales: z.enum(["b2c", "b2b", "both"]).optional(),
      status: z.enum(["planning", "unregistered", "registered", "notice"]).optional(),
      urgency: z.enum(["weeks", "months", "deadline"]).optional(),
      /** Embudo EPR (#61): materiales, toneladas aproximadas al año y destino de los envases. */
      materials: z.array(z.enum(["paper", "plastic", "glass", "metal", "wood", "composite"])).max(6).default([]),
      tonnes: z.enum(["lt1", "1-15", "15-50", "gt50", "unknown"]).optional(),
      flow: z.enum(["household", "commercial", "both"]).optional(),
      scheme: z.enum(["yes", "no", "unknown"]).optional(),
    })
    .optional(),
  sourcePage: text(300).default("/"),
  landingPage: text(300).optional(),
  referrer: text(300).optional(),
  utm: z
    .object({ source: text(100).optional(), medium: text(100).optional(), campaign: text(100).optional() })
    .optional(),
  privacy: z.literal(true, { error: "Debes aceptar la política de privacidad" }),
  marketing: z.boolean().default(false),
  /** Trampa para bots: un humano lo deja vacío. La ruta descarta en silencio el envío si llega relleno; el esquema no lo rechaza (un 422 delataría la trampa y dejaría inalcanzable la comprobación). */
  website: z.string().max(500).optional(),
  startedAt: z.number().int().optional(),
}).refine((l) => Boolean(l.email) || Boolean(l.phone && l.phone.replace(/\D/g, "").length >= 9), {
  message: "Indica un correo electrónico o un teléfono",
  path: ["email"],
});

export type LeadInput = z.input<typeof leadSchema>;
export type Lead = z.output<typeof leadSchema>;
