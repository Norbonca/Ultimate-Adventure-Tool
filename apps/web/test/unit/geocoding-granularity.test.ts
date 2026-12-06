// UX-026: a geokódoló eddig az első Nominatim-találatot feltétel nélkül elfogadta. A
// `város + megye + ország` hármas önellentmondása — Budapest nem Pest megyében van — ezért
// egy Dabas melletti tanyát adott vissza városként, és a túra rossz helyre került a 3D térképen.
// A tesztben szereplő válaszok a 2026-12-05-i valódi Nominatim-hívásokból származnak.
import { describe, expect, it } from "vitest";
import { matchesGranularity, type GeocodeCandidate } from "@/lib/geocoding";

// country=HU&state=Pest&city=Budapest első találata
const dabasiTanya: GeocodeCandidate = {
  lat: "47.1913238",
  lon: "19.2380905",
  display_name: "Nádas Birtok, 1, Mántelek, Dabas, Dabasi járás, Pest megye, 2371, Magyarország",
  category: "place",
  type: "farm",
  addresstype: "farm",
  place_rank: 22,
};

// country=HU&city=Budapest első találata
const budapest: GeocodeCandidate = {
  lat: "47.4978789",
  lon: "19.0402383",
  display_name: "Budapest, Magyarország",
  category: "boundary",
  type: "administrative",
  addresstype: "city",
  place_rank: 16,
};

describe("matchesGranularity", () => {
  it("városként nem fogadja el a tanyát", () => {
    expect(matchesGranularity(dabasiTanya, "city")).toBe(false);
  });

  it("városként elfogadja a várost", () => {
    expect(matchesGranularity(budapest, "city")).toBe(true);
  });

  it("elfogadja a kisebb településtípusokat is", () => {
    for (const type of ["town", "village", "municipality", "suburb", "hamlet", "city_district"]) {
      expect(matchesGranularity({ addresstype: type, place_rank: 19 }, "city")).toBe(true);
    }
  });

  it("városként nem fogad el házat, üzletet vagy címpontot", () => {
    for (const type of ["house", "building", "shop", "amenity", "road"]) {
      expect(matchesGranularity({ addresstype: type, place_rank: 26 }, "city")).toBe(false);
    }
  });

  it("közigazgatási határt rang szerint fogad el", () => {
    expect(matchesGranularity({ category: "boundary", type: "administrative", place_rank: 16 }, "city")).toBe(true);
    expect(matchesGranularity({ category: "boundary", type: "administrative", place_rank: 22 }, "city")).toBe(false);
    expect(matchesGranularity({ category: "boundary", type: "administrative", place_rank: 12 }, "region")).toBe(true);
    expect(matchesGranularity({ category: "boundary", type: "administrative", place_rank: 16 }, "region")).toBe(false);
  });

  it("megyeként a megyét, országként az országot fogadja el", () => {
    expect(matchesGranularity({ addresstype: "county", place_rank: 12 }, "region")).toBe(true);
    expect(matchesGranularity({ addresstype: "city", place_rank: 16 }, "region")).toBe(false);
    expect(matchesGranularity({ addresstype: "country", place_rank: 4 }, "country")).toBe(true);
    expect(matchesGranularity({ addresstype: "state", place_rank: 8 }, "country")).toBe(false);
  });

  it("ismeretlen vagy hiányzó mezők esetén nem fogad el", () => {
    expect(matchesGranularity({}, "city")).toBe(false);
    expect(matchesGranularity({ addresstype: "" }, "city")).toBe(false);
  });
});
