#!/usr/bin/env node
/**
 * Avisa a IndexNow (Bing, Yandex, Seznam, Naver...) de las URL del sitemap publicado.
 * La clave es pública por diseño: el fichero /<clave>.txt de public/ la demuestra. No es un secreto.
 *
 * Uso: node scripts/indexnow.mjs            → todas las URL del sitemap
 *      node scripts/indexnow.mjs /en/blog/   → solo las que contienen ese texto
 */
const HOST = "asesoriafiscalecommerce.es";
const KEY = "594a6b0382998c76ad18c37a4f170e5b";
const filter = process.argv[2] ?? "";

const keyRes = await fetch(`https://${HOST}/${KEY}.txt`);
if (!keyRes.ok || (await keyRes.text()).trim() !== KEY) {
  console.error(`La clave no está publicada en https://${HOST}/${KEY}.txt (¿falta desplegar?)`);
  process.exit(1);
}
const xml = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const urls = [...new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]))].filter((u) => u.includes(filter));
if (urls.length === 0) {
  console.error("Sin URL que enviar.");
  process.exit(1);
}
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls.slice(0, 10000) }),
});
console.log(`IndexNow: ${res.status} ${res.statusText} — ${urls.length} URL enviadas`);
process.exit(res.status === 200 || res.status === 202 ? 0 : 1);
