/**
 * One canonical form for every phone number: E.164 with `+`. Syrian mobiles
 * may be typed the local way (`09…`, `9…`, `9639…`, `009639…`), with Arabic
 * or Persian digits and with separators.
 */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let text = value
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '');
  if (/^0?9\d{8}$/.test(text)) return `+963${text.replace(/^0/, '')}`;
  if (text.startsWith('00')) text = '+' + text.slice(2);
  if (!text.startsWith('+') && /^\d{8,15}$/.test(text)) text = '+' + text;
  // The trunk zero is often kept after the country code: +963 09….
  text = text.replace(/^\+96309(?=\d{8}$)/, '+9639');
  return /^\+[1-9]\d{7,14}$/.test(text) ? text : null;
}
