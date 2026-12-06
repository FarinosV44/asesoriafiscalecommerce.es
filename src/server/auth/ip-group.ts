/**
 * Agrupa la clave de IP de `clientIp` (`limitIp`) para los límites en memoria. IPv4 se devuelve tal cual. IPv6 llega ya en /64
 * (`g1:g2:g3:g4::/64`); aquí se agrupa en un prefijo más corto (/48 o /56), porque quien controla un /48 o un /56 puede cambiar de
 * /64 a voluntad y esquivar un límite por /64. Una cadena que no tiene esa forma se devuelve sin tocar.
 */
const V6_64 = /^([0-9a-f]{1,4}):([0-9a-f]{1,4}):([0-9a-f]{1,4})(?::([0-9a-f]{1,4}))?::\/64$/i;

export function groupIpKey(ip: string, prefix: 48 | 56): string {
  const m = V6_64.exec(ip);
  if (!m) return ip;
  const head = `${m[1]}:${m[2]}:${m[3]}`;
  if (prefix === 48) return `${head}::/48`.toLowerCase();
  const fourth = Number.parseInt(m[4] ?? "0", 16) & 0xff00;
  return `${head}:${fourth.toString(16)}::/56`.toLowerCase();
}
