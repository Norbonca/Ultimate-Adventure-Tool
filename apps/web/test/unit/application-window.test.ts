// UX-023: a lejárt határidejű és a már lezajlott túrára sem a gomb, sem az `applyToTrip`
// nem engedhet jelentkezni. A szabály egyetlen helyen van leírva, ez a teszt azt méri.
import { describe, expect, it } from "vitest";
import { applicationClosedReason, isApplicationClosed, applicationClosedErrorKey } from "@/lib/trips/application-window";

const NOW = new Date("2026-12-06T12:00:00.000Z");
const nyitott = { status: "published", registrationDeadline: null, startDate: "2027-05-01", endDate: "2027-05-08" };

describe("applicationClosedReason", () => {
  it("nyitott túránál nincs ok", () => {
    expect(applicationClosedReason(nyitott, NOW)).toBeNull();
    expect(isApplicationClosed(nyitott, NOW)).toBe(false);
  });

  it("nem közzétett állapot zár", () => {
    expect(applicationClosedReason({ ...nyitott, status: "draft" }, NOW)).toBe("not_open");
    expect(applicationClosedReason({ ...nyitott, status: "cancelled" }, NOW)).toBe("not_open");
    expect(applicationClosedReason({ ...nyitott, status: "registration_open" }, NOW)).toBeNull();
  });

  it("a lejárt jelentkezési határidő zár", () => {
    expect(applicationClosedReason({ ...nyitott, registrationDeadline: "2026-12-05T23:59:00.000Z" }, NOW)).toBe("deadline_passed");
    expect(applicationClosedReason({ ...nyitott, registrationDeadline: "2026-12-06T23:59:00.000Z" }, NOW)).toBeNull();
  });

  it("a már lezajlott túra zár", () => {
    expect(applicationClosedReason({ ...nyitott, startDate: "2026-11-01", endDate: "2026-11-08" }, NOW)).toBe("trip_past");
  });

  it("az utolsó napján még nyitott marad", () => {
    expect(applicationClosedReason({ ...nyitott, startDate: "2026-12-01", endDate: "2026-12-06" }, NOW)).toBeNull();
  });

  it("végdátum nélkül a kezdet zár", () => {
    expect(applicationClosedReason({ ...nyitott, startDate: "2026-12-05", endDate: null }, NOW)).toBe("trip_past");
    expect(applicationClosedReason({ ...nyitott, startDate: "2026-12-06", endDate: null }, NOW)).toBeNull();
  });

  it("dátum nélküli (rugalmas) túrát nem zár le a dátumszabály", () => {
    expect(applicationClosedReason({ ...nyitott, startDate: null, endDate: null }, NOW)).toBeNull();
  });

  it("az állapot erősebb, mint a határidő", () => {
    expect(applicationClosedReason({ ...nyitott, status: "draft", registrationDeadline: "2020-01-01T00:00:00.000Z" }, NOW)).toBe("not_open");
  });
});

describe("applicationClosedErrorKey", () => {
  it("okonként más hibakulcs", () => {
    expect(applicationClosedErrorKey("deadline_passed")).toBe("trips.errors.registrationDeadlinePassed");
    expect(applicationClosedErrorKey("trip_past")).toBe("trips.errors.tripAlreadyStarted");
    expect(applicationClosedErrorKey("not_open")).toBe("trips.errors.tripNotAcceptingApplications");
  });
});
