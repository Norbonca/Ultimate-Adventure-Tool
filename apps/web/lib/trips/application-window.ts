/**
 * Mikor fogad egy túra jelentkezést (UX-023).
 *
 * A sorozatoknál időpontonként eddig is volt „lezárult” fogalom, de egy
 * időpontos túránál sem a gomb, sem az `applyToTrip` nem nézte a jelentkezési
 * határidőt és a dátumot: lejárt túrára a jelentkezés sikerrel lement.
 *
 * Ez a modul az egyetlen hely, ahol a szabály le van írva — a túra adatlapja,
 * az időpontválasztó és a kiszolgálói művelet is innen veszi.
 */

export const OPEN_TRIP_STATUSES = ["published", "registration_open"] as const;

export type ApplicationClosedReason = "not_open" | "deadline_passed" | "trip_past";

export interface ApplicationWindow {
  /** A túra állapota (`published`, `draft`, `cancelled` …). */
  status: string;
  /** Jelentkezési határidő, ISO időbélyeg; `null`, ha nincs. */
  registrationDeadline?: string | null;
  /** A túra kezdete, `ÉÉÉÉ-HH-NN`. */
  startDate?: string | null;
  /** A túra vége, `ÉÉÉÉ-HH-NN`; ha nincs, a kezdet zárja. */
  endDate?: string | null;
}

/**
 * Megmondja, miért nem fogad jelentkezést a túra — vagy `null`, ha fogad.
 * A dátumokat naptári napra hasonlítjuk: a túra az utolsó napja végéig nyitott
 * marad, hogy az aznapi csatlakozás ne akadjon el időzóna-különbségen.
 */
export function applicationClosedReason(
  trip: ApplicationWindow,
  now: Date = new Date()
): ApplicationClosedReason | null {
  if (!OPEN_TRIP_STATUSES.includes(trip.status as (typeof OPEN_TRIP_STATUSES)[number])) {
    return "not_open";
  }
  if (trip.registrationDeadline && trip.registrationDeadline < now.toISOString()) {
    return "deadline_passed";
  }
  const lastDay = trip.endDate || trip.startDate;
  if (lastDay && lastDay < now.toISOString().slice(0, 10)) {
    return "trip_past";
  }
  return null;
}

export function isApplicationClosed(trip: ApplicationWindow, now: Date = new Date()): boolean {
  return applicationClosedReason(trip, now) !== null;
}

/** A kiszolgálói művelet hibakulcsa a lezárás okához. */
export function applicationClosedErrorKey(reason: ApplicationClosedReason): string {
  switch (reason) {
    case "deadline_passed":
      return "trips.errors.registrationDeadlinePassed";
    case "trip_past":
      return "trips.errors.tripAlreadyStarted";
    default:
      return "trips.errors.tripNotAcceptingApplications";
  }
}
