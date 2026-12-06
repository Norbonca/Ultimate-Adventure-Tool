/**
 * A hitelesítés utáni visszairányítás feloldása (UX-025).
 *
 * Az alkalmazás kilenc helyen állít elő `?redirect=…` paramétert (jelentkezés,
 * ötletbeküldés, költségoldal, profil), és 2026-12-05-ig egyetlen oldal sem
 * olvasta ki: a belépés és a regisztráció fixen a `/dashboard`-ra lépett, így a
 * belépési fal elnyelte azt, amit a felhasználó csinálni akart.
 *
 * Csak alkalmazáson belüli, abszolút útvonal fogadható el. A protokoll-relatív
 * (`//host`) és a sémás alak nyitott átirányítást adna, a hitelesítési oldalak
 * pedig körbe küldenék a felhasználót.
 */

export const DEFAULT_AFTER_AUTH = "/dashboard";

/** Hitelesítési útvonalak: ide visszairányítani kört jelentene. */
const AUTH_ROUTES = ["/login", "/register", "/forgot-password", "/reset-password", "/callback", "/account-restore"];

export function safeRedirect(value: string | null | undefined, fallback: string = DEFAULT_AFTER_AUTH): string {
  if (!value) return fallback;
  const raw = value.trim();
  if (!raw.startsWith("/")) return fallback;
  if (raw.startsWith("//") || raw.includes("\\")) return fallback;

  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (decoded.startsWith("//") || decoded.includes("\\")) return fallback;
  if (/^[a-z][a-z0-9+.-]*:/i.test(decoded)) return fallback;

  const path = decoded.split(/[?#]/, 1)[0];
  if (AUTH_ROUTES.some((route) => path === route || path.startsWith(`${route}/`))) return fallback;

  return raw;
}

/** A böngésző címsorából olvassa ki a `redirect` paramétert. */
export function readRedirectParam(search: string, fallback: string = DEFAULT_AFTER_AUTH): string {
  try {
    return safeRedirect(new URLSearchParams(search).get("redirect"), fallback);
  } catch {
    return fallback;
  }
}
