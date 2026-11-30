import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3100";
const widths = (process.env.WIDTHS ?? "375,768,1024,1366").split(",").map(Number);
const shots = process.env.SHOTS; // dir for screenshots
const sm = await (await fetch(BASE + "/sitemap.xml")).text();
let paths = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
if (process.env.ONLY) paths = process.env.ONLY.split(",");
paths.push("/admin/", "/admin/solicitudes/", "/admin/contenido/", "/admin/seo/", "/admin/ajustes/");
paths = [...new Set(paths)];

function detect() {
  const vw = document.documentElement.clientWidth, out = [];
  const desc = (e) => (e.textContent || e.getAttribute?.("aria-label") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 45);
  if (document.documentElement.scrollWidth > vw + 1) {
    const wide = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 2 && r.width > 0 && getComputedStyle(e).position !== "fixed"; });
    const tops = wide.filter((e) => !wide.includes(e.parentElement)).slice(0, 4).map((e) => e.tagName + "." + String(e.className.baseVal ?? e.className).slice(0, 70) + " r=" + Math.round(e.getBoundingClientRect().right));
    out.push("HSCROLL " + document.documentElement.scrollWidth + ">" + vw + " " + tops.join(" | "));
  }
  const leaves = [...document.querySelectorAll("body *")].filter((e) => {
    if (e.closest(".sr-only,[hidden],[aria-hidden=true]")) return false;
    let p = e; while (p && p !== document.body) { const c = getComputedStyle(p); if (c.display === "none" || c.visibility === "hidden" || +c.opacity === 0) return false; p = p.parentElement; }
    return [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || ["IMG", "svg", "INPUT", "SELECT", "BUTTON", "TEXTAREA"].includes(e.tagName);
  });
  const clip = (e) => { let r = e.getBoundingClientRect(); let L=r.left,T=r.top,Ri=r.right,B=r.bottom; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.overflowX !== "visible" || c.overflowY !== "visible" || c.contentVisibility === "hidden" || (p.tagName==="DETAILS" && !p.open && !e.closest("summary"))) { if (p.tagName==="DETAILS" && !p.open && !e.closest("summary")) return {width:0,height:0}; const q = p.getBoundingClientRect(); L=Math.max(L,q.left);T=Math.max(T,q.top);Ri=Math.min(Ri,q.right);B=Math.min(B,q.bottom);} } return {left:L,top:T,right:Ri,bottom:B,width:Ri-L,height:B-T}; };
  const R = leaves.map((e) => ({ e, r: clip(e) })).filter((o) => o.r.width > 2 && o.r.height > 2);
  const seen = new Set(); const stuck = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p).position; if (c === "fixed" || c === "sticky") return p; } return null; };
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue; if (stuck(a.e) !== stuck(b.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 3 && h > 3) { const k = desc(a.e) + "|" + desc(b.e); if (seen.has(k)) continue; seen.add(k); out.push(`OVERLAP "${desc(a.e)}" x "${desc(b.e)}" ${Math.round(w)}x${Math.round(h)} @y${Math.round(a.r.top + scrollY)}`); if (out.length > 15) return out; }
  }
  for (const { e } of R) {
    const cs = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && !["auto", "scroll"].includes(cs.overflowX) && !["INPUT", "SELECT", "TEXTAREA", "svg"].includes(e.tagName)) out.push(`CLIPPED(${cs.overflowX}) "${desc(e)}" ${e.scrollWidth}>${e.clientWidth}`);
  }
  // Palabras partidas a mitad (p. ej. «01» en dos líneas): un texto sin espacios que ocupa más de una línea.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode()); ) {
    const raw = n.textContent;
    if (raw.trim().length < 2 || !n.parentElement || n.parentElement.closest(".sr-only,[hidden],[aria-hidden=true],script,style")) continue;
    // Cada palabra por separado: detecta también palabras partidas dentro de una frase (p. ej. un H1 alemán).
    for (const m of raw.matchAll(/\S{2,}/g)) {
      const txt = m[0];
      if (/[-/]/.test(txt.slice(1, -1))) continue; // guiones y rutas pueden cortarse por ahí
      const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + txt.length);
      const tops = new Set([...rg.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      if (tops.size > 1) out.push(`BROKEN "${txt.slice(0, 30)}" en ${tops.size} líneas`);
    }
  }
  return out.slice(0, 20);
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const results = {};
await Promise.all(widths.map(async (w) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, httpCredentials: process.env.ADMIN_USER ? { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASSWORD } : undefined });
  await ctx.addCookies([{ name: "ecc-consent", value: "denied", url: BASE }]);
  const page = await ctx.newPage();
  for (const p of paths) {
    try {
      const resp = await page.goto(BASE + p, { waitUntil: "load" });
      if (!resp || resp.status() >= 400) continue;
      const btn = page.getByRole("button", { name: "Rechazar" });
      if (await btn.count()) await btn.first().click().catch(() => {});
      await page.waitForTimeout(150);
      const o = await page.evaluate(detect);
      if (o.length) results[`${w} ${p}`] = o;
      if (shots) { const H = await page.evaluate(() => document.documentElement.scrollHeight); for (let y = 0, i = 0; y < H && i < 20; y += 850, i++) await page.screenshot({ path: `${shots}/${w}${p.replaceAll("/", "_")}${String(i).padStart(2, "0")}.png`, clip: { x: 0, y, width: w, height: Math.min(850, H - y) }, fullPage: true }); }
    } catch (e) { results[`${w} ${p}`] = ["ERR " + e.message.slice(0, 100)]; }
  }
  await ctx.close();
}));
await browser.close();
fs.writeFileSync(process.env.OUT ?? "audit.json", JSON.stringify(results, null, 1));
console.log(Object.keys(results).length, "pages with issues");
