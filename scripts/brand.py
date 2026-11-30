"""Genera las variantes del logotipo en public/brand/ a partir de la geometría aprobada.
Uso: python3 scripts/brand.py  (requiere rsvg-convert para los PNG)."""
import os, subprocess
OUT = "public/brand"; os.makedirs(OUT, exist_ok=True)
C1 = "M512.6 76A113 113 0 1 0 512.6 244"; C2 = "M675.6 76A113 113 0 1 0 675.6 244"
BAND = "M100 244H285C350 244 352 152 430 150H642"
E_PATH = "M0 0H250V62H90V112H215V172H90V223H230V285H0Z"
TONES = {
  "": ("#1B1512", "#F2462E", "#FBF5EC"),
  "-negative": ("#FFFBF5", "#F2462E", "#1B1512"),
  "-mono": ("#1B1512", "#1B1512", "#FFFFFF"),
  "-mono-negative": ("#FFFFFF", "#FFFFFF", "#1B1512"),
}
def mark(ink, coral, bg):
    return (f'<path fill="{ink}" transform="translate(12 15) skewX(-15) translate(76 0)" d="{E_PATH}"/>'
            f'<g fill="none"><path d="{C1}" stroke="{bg}" stroke-width="92"/><path d="{C1}" stroke="{ink}" stroke-width="72"/>'
            f'<path d="{C2}" stroke="{bg}" stroke-width="92"/><path d="{C2}" stroke="{ink}" stroke-width="72"/>'
            f'<path d="{BAND}" stroke="{bg}" stroke-width="44"/><path d="{BAND}" stroke="{coral}" stroke-width="26"/></g>')
def words(ink):
    f = "font-family=\"'Helvetica Neue', Helvetica, Arial, sans-serif\""
    return (f'<g fill="{ink}" {f}><text x="833" y="66" font-size="64" letter-spacing="30">EUROPEAN</text>'
            f'<text x="828" y="200" font-size="122" font-weight="700" letter-spacing="9">COMMERCE</text>'
            f'<text x="833" y="285" font-size="64" letter-spacing="30">COMPLIANCE</text></g>')
def svg(vb, body, bg=None, w=None):
    rect = f'<rect width="100%" height="100%" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><title>European Commerce Compliance</title>{rect}{body}</svg>\n'
for suf,(ink,coral,bg) in TONES.items():
    solid = suf != ""
    open(f"{OUT}/ecc-logo{suf}.svg","w").write(svg("0 0 1650 325", mark(ink,coral,bg)+f'<rect x="770" y="10" width="13" height="292" fill="{coral}"/>'+words(ink), bg if "negative" in suf else None))
    open(f"{OUT}/ecc-mark{suf}.svg","w").write(svg("0 0 760 325", mark(ink,coral,bg), bg if "negative" in suf else None))
# Favicon: monograma en negativo sobre tinta, centrado en un cuadrado.
# Contorno visible del monograma (medido con trazos): x 11-699, y 11-308; centro (355, 159.5).
# El fondo se dibuja sobre todo el viewBox: con rect width="100%" empezaba en (0,0) y dejaba
# transparente la franja superior cuando el viewBox tenía origen negativo (favicon «cortado por arriba»).
def square(side, rx, ink, coral, bg):
    x, y = 355 - side / 2, 159.5 - side / 2
    tile = f'<rect x="{x:g}" y="{y:g}" width="{side}" height="{side}" rx="{rx}" fill="{bg}"/>'
    return svg(f"{x:g} {y:g} {side} {side}", tile + mark(ink, coral, bg))
NEG = ("#FFFBF5", "#F2462E", "#1B1512")
open(f"{OUT}/favicon.svg","w").write(square(780, 156, *NEG))          # monograma al 88 % del ancho, esquinas redondeadas
open(f"{OUT}/apple-touch-icon.svg","w").write(square(905, 0, *NEG))   # iOS redondea solo; más aire alrededor
def png(src, dst, w, h=None):
    args = ["rsvg-convert", "-w", str(w)] + (["-h", str(h)] if h else []) + [src, "-o", dst]
    subprocess.run(args, check=True)
png(f"{OUT}/apple-touch-icon.svg", f"{OUT}/apple-touch-icon.png", 180, 180)
png(f"{OUT}/apple-touch-icon.svg", f"{OUT}/icon-512.png", 512, 512)
png(f"{OUT}/apple-touch-icon.svg", f"{OUT}/icon-192.png", 192, 192)
# Imagen social 1200x630
og = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#1B1512"/>'
      '<rect x="0" y="0" width="220" height="10" fill="#F2462E"/>'
      f'<g transform="translate(90 120) scale(0.62)">{mark("#FFFBF5","#F2462E","#1B1512")}<rect x="770" y="10" width="13" height="292" fill="#F2462E"/>{words("#FFFBF5")}</g>'
      '<text x="90" y="430" fill="#FBF5EC" font-family="Helvetica, Arial, sans-serif" font-size="46" font-weight="700">IVA, EPR, GPSR y abogados para ecommerce</text>'
      '<text x="90" y="490" fill="#F3E9DA" font-family="Helvetica, Arial, sans-serif" font-size="30">España y Europa · Respaldo jurídico de Praetoria Abogados</text></svg>')
open(f"{OUT}/og.svg","w").write(og)
png(f"{OUT}/og.svg", "public/og.png", 1200, 630)
print("ok")
