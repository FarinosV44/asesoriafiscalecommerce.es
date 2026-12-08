import { Schibsted_Grotesk } from "next/font/google";

/**
 * Tipografía del área privada: Archivo, la misma del panel /admin y de DECA (autoalojada por next/font). Un grotesco de trazo
 * firme y proporción contenida que da a menús, cabeceras y cifras el acabado de producto que Inter y Outfit (la web pública) no
 * dan a 14-15 px. Se aplica solo dentro de `.app-shell` (shell.css); la web pública no cambia.
 */
export const archivo = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-archivo", display: "swap" });
