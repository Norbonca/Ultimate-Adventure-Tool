// UX-025: a hitelesítés utáni visszairányítás csak alkalmazáson belüli útvonalra mehet.
// A belépési linkek kilenc helyen adnak `?redirect=` paramétert; a feloldás nem nyithat
// kiskaput külső címre, és nem küldheti körbe a felhasználót a hitelesítési oldalakon.
import { describe, expect, it } from "vitest";
import { DEFAULT_AFTER_AUTH, readRedirectParam, safeRedirect } from "@/lib/safe-redirect";

describe("safeRedirect", () => {
  it("elfogadja az alkalmazáson belüli útvonalat", () => {
    expect(safeRedirect("/ideas/new")).toBe("/ideas/new");
    expect(safeRedirect("/trips/split-vitorlas-tura/expenses")).toBe("/trips/split-vitorlas-tura/expenses");
    expect(safeRedirect("/ideas/new?category=hiking")).toBe("/ideas/new?category=hiking");
  });

  it("hiányzó vagy üres érték esetén az alapértelmezést adja", () => {
    expect(safeRedirect(null)).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect(undefined)).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("   ")).toBe(DEFAULT_AFTER_AUTH);
  });

  it("elutasítja a külső és a protokoll-relatív címet", () => {
    expect(safeRedirect("https://evil.example")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("//evil.example")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("/\\evil.example")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("javascript:alert(1)")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("%2f%2fevil.example")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("/%2f%2fevil.example")).toBe(DEFAULT_AFTER_AUTH);
  });

  it("elutasítja a relatív utat, mert az a hívó oldaltól függ", () => {
    expect(safeRedirect("ideas/new")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("../admin")).toBe(DEFAULT_AFTER_AUTH);
  });

  it("nem irányít vissza hitelesítési oldalra", () => {
    expect(safeRedirect("/login")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("/register?redirect=/login")).toBe(DEFAULT_AFTER_AUTH);
    expect(safeRedirect("/reset-password/abc")).toBe(DEFAULT_AFTER_AUTH);
    // a hasonló kezdetű, de más útvonal viszont jó
    expect(safeRedirect("/logins-report")).toBe("/logins-report");
  });

  it("megadott tartalékra esik vissza", () => {
    expect(safeRedirect(null, "/trips")).toBe("/trips");
  });
});

describe("readRedirectParam", () => {
  it("a címsorból olvassa ki a paramétert", () => {
    expect(readRedirectParam("?redirect=%2Fideas%2Fnew")).toBe("/ideas/new");
    expect(readRedirectParam("?error=auth")).toBe(DEFAULT_AFTER_AUTH);
    expect(readRedirectParam("")).toBe(DEFAULT_AFTER_AUTH);
  });
});
