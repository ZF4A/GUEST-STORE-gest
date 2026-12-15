// Prices are stored ×100 (e.g. 2 500 FCFA is stored as 250000).
export function formatFCFA(stored: number): string {
  return `${Math.round(stored / 100).toLocaleString("fr-FR")} FCFA`;
}

export function formatDateTime(value: string | Date): string {
  const d = new Date(value);
  return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

export function formatTime(value: string | Date): string {
  return new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/** Local midnight of a "YYYY-MM-DD" input value. */
export function dateInputToStart(value: string): Date | undefined {
  if (!value) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Local midnight of the day AFTER a "YYYY-MM-DD" input value (exclusive end). */
export function dateInputToEnd(value: string): Date | undefined {
  if (!value) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d + 1);
}

export function todayInputValue(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const TOKEN_KEY = "glamour_token";

export function authHeaders(): Record<string, string> {
  const token = localStorage.getItem(TOKEN_KEY);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** How often shared screens refresh so every device sees the same stock. */
export const LIVE_REFRESH_MS = 15_000;
