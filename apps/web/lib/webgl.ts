/**
 * WebGL-képesség ellenőrzése (UX-027).
 *
 * A 3D térképet a MapLibre GL rajzolja, amihez WebGL kell. Ahol nincs — régi
 * vagy korlátozott böngésző, kikapcsolt hardveres gyorsítás, fej nélküli
 * tesztkörnyezet —, a renderer indításkor hibára fut, és a felhasználó csak
 * annyit lát, hogy „nem sikerült betölteni”. Ez félrevezető: nem a betöltés
 * hibázott, hanem a böngésző nem tudja megjeleníteni.
 */
export function hasWebGlSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return true;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}
