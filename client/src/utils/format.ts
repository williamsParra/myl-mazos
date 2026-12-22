/**
 * Utilidades puras de formato y normalización compartidas en el cliente.
 */

export function formatClp(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? "-" : "";
  const digits = Math.abs(safe).toString();
  return `${sign}$${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function normalizeTextForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
