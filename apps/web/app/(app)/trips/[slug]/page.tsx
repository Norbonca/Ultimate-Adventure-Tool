import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { TutorialHelp } from "@/components/tutorials/TutorialHelp";
import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { applicationClosedReason, OPEN_TRIP_STATUSES } from "@/lib/trips/application-window";
import Link from "next/link";
import { fetchTripBySlug, fetchCategoryParametersForDisplay, fetchMyParticipation, fetchCrewPositions } from "../actions";
import { CATEGORY_DISPLAY, DIFFICULTY_LEVELS } from "@/lib/categories";
import { getServerT, getServerLocale } from "@/lib/i18n/server";
import { createT, type Locale } from "@uat/i18n";
import { AppHeader } from "@/components/AppHeader";
import { BackButtonNight } from "@/components/BackButton";
import { ApplyButton, type ApplySeriesOption } from "@/components/ApplyButton";
import { SeriesDatesSection, type SeriesDateRow } from "@/components/trip-series/SeriesDatesSection";
import { TripCancelledBanner } from "@/components/trip-forms/TripCancelledBanner";
import { CANCELLATION_REASON_LABEL, type CancellationReason } from "@/lib/trip-deletion";
import { Icon } from "@/components/Icon";
import { formatParameterValue, type ParameterDisplayOption } from "@/lib/i18n/localized";
import { formatLocalDate, formatUtcOffset } from "@/lib/timezone";
import { getTripCalendar } from "@/lib/calendar/trip-calendar";
import { alertText, badgeText, countryName } from "@/lib/calendar/alert-text";
import { endOfLocalDay, formatInstant } from "@/lib/calendar/time";
import { CalendarAlerts, CalendarBadge, DualTime } from "@/components/calendar/CalendarUi";
import { CoverImage } from "@/components/ui/CoverImage";
import { fetchTripBySlugForAdmin } from "@/lib/admin-auth";
import { getIdeaForTrip } from "@/lib/ideas/queries";
import { ShareButton } from "@/components/share/ShareButton";
import { isTripPublic, plainExcerpt, tripOgImagePath } from "@/lib/share/trip-share";
import { tripStructuredData } from "@/lib/share/trip-structured-data";
import { JsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/lib/seo";

interface TripDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: TripDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const trip = (await fetchTripBySlug(slug)) ?? (await fetchTripBySlugForAdmin(slug));
  if (!trip) return {};
  const { t, locale } = await getServerT();

  // FR-M02-010: formázásmentes, ≤ 200 karakteres leírás; a túra saját megosztóképe (1200×630).
  const description =
    plainExcerpt(trip.short_description as string | null) ||
    plainExcerpt(typeof trip.description === "string" ? trip.description : null) ||
    t("metadata.tripFallbackDescription");

  const isPublic = isTripPublic(trip);
  return pageMeta({
    locale,
    title: trip.title as string,
    description,
    path: `/trips/${slug}`,
    type: "article",
    ...(isPublic
      ? { image: { url: tripOgImagePath(slug, trip.updated_at as string | null), width: 1200, height: 630, alt: trip.title as string } }
      : {}),
    noindex: !isPublic,
  });
}

export default async function TripDetailPage({ params }: TripDetailPageProps) {
  const { slug } = await params;
  const trip = (await fetchTripBySlug(slug)) ?? (await fetchTripBySlugForAdmin(slug));

  if (!trip) {
    notFound();
  }

  const { t } = await getServerT();
  const locale = await getServerLocale();
  const dateLocale = locale === "en" ? "en-US" : "hu-HU";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isOrganizer = user?.id === trip.organizer_id;

  const [paramDefs, myParticipation, staffCountResult, crewPositions, bornFromIdea, tripCalendar] = await Promise.all([
    fetchCategoryParametersForDisplay(trip.category_id, trip.sub_discipline_id),
    fetchMyParticipation(trip.id),
    supabase
      .from("trip_participants")
      .select("id", { count: "exact", head: true })
      .eq("trip_id", trip.id)
      .eq("is_staff_seat", true),
    fetchCrewPositions(trip.id),
    // M23 V1.1 — jelvények (S2), figyelmeztetések (S11), kettős időpont (S10); hiba esetén csendben üres
    getIdeaForTrip(trip.id).catch(() => null),
    getTripCalendar(
      {
        start_date: trip.start_date,
        end_date: trip.end_date,
        timezone: trip.timezone,
        location_country: trip.location_country,
        registration_deadline_date: trip.registration_deadline_date ? String(trip.registration_deadline_date) : null,
      },
      locale === "en" ? "en" : "hu",
    ).catch(() => null),
  ]);
  const tr = t as unknown as (key: string, params?: Record<string, string | number>) => string;
  const calendarBadges = (tripCalendar?.badges ?? []).map((b) => ({ kind: b.kind, label: badgeText(b, tr, locale) }));
  const calendarAlerts = (tripCalendar?.alerts ?? []).map((a) => ({ id: a.id, severity: a.severity, icon: a.icon, ...alertText(a, tr, locale) }));
  const viewerTz = tripCalendar?.viewer.timezone ?? null;
  // Norbert (2026-10-30): a túra helye szerinti helyi idő az alap, és ezt jól láthatóan jelezzük — chip a gyorsinfó sávban
  const tripTz = trip.timezone && trip.timezone !== "UTC" ? trip.timezone : (tripCalendar?.tripTimezone ?? trip.timezone ?? "UTC");
  const tripTzChip = t("calendar.section.localTimeChip", { timezone: tripTz, offset: formatUtcOffset(tripTz) });
  const deadlineInstant = trip.registration_deadline_date
    ? formatInstant(new Date(endOfLocalDay(String(trip.registration_deadline_date), trip.timezone || "UTC").getTime() - 60_000), {
        tripTz: trip.timezone || "UTC",
        viewerTz,
        locale,
      })
    : null;
  const filledStaff = staffCountResult.count ?? 0;
  // Mobil ragadós sáv: meglévő jelentkezés állapota a „Jelentkezem” helyett
  const STICKY_STATUS: Record<string, string> = {
    pending: "pending", approved: "approved", approved_pending_payment: "approvedPendingPayment",
    participant: "participant", waitlisted: "waitlisted", rejected: "rejected",
  };
  const myStatus = (myParticipation as { status?: string } | null)?.status ?? "";
  const stickyStatusKey = !isOrganizer ? STICKY_STATUS[myStatus] ?? null : null;
  const totalStaff = trip.staff_seats ?? 0;
  const totalGuests = trip.max_participants ?? 0;
  const teamTotal = totalGuests + totalStaff;

  const catRaw = trip.categories;
  const category = (Array.isArray(catRaw) ? catRaw[0] : catRaw) as {
    id: string;
    name: string;
    name_localized: Record<string, string>;
    icon_name: string;
    color_hex: string;
  } | null;

  const orgRaw = trip.profiles;
  const organizer = (Array.isArray(orgRaw) ? orgRaw[0] : orgRaw) as {
    id: string;
    display_name: string | null;
    avatar_url: string | null;
    slug: string | null;
    subscription_tier: string | null;
  } | null;

  const subRaw = trip.sub_disciplines;
  const subDisc = (Array.isArray(subRaw) ? subRaw[0] : subRaw) as {
    id: string;
    name: string;
    name_localized: Record<string, string>;
  } | null;

  const catDisplay = category ? CATEGORY_DISPLAY[category.name] : null;
  const diffLevel = DIFFICULTY_LEVELS.find((l) => l.value === trip.difficulty);
  const diffLabelText = diffLevel
    ? locale === "en" ? diffLevel.labelEn : diffLevel.label
    : "";
  const categoryDetails = (trip.category_details || {}) as Record<string, unknown>;

  // Localized category/sub-discipline names
  const categoryName = category
    ? (category.name_localized as Record<string, string>)?.[locale] || category.name
    : "";
  const subDiscName = subDisc
    ? (subDisc.name_localized as Record<string, string>)?.[locale] || subDisc.name
    : "";

  const startDate = trip.start_date
    ? new Date(trip.start_date).toLocaleDateString(dateLocale, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;
  const endDate = trip.end_date
    ? new Date(trip.end_date).toLocaleDateString(dateLocale, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  const dayCount =
    trip.start_date && trip.end_date
      ? Math.ceil(
          (new Date(trip.end_date).getTime() -
            new Date(trip.start_date).getTime()) /
            (1000 * 60 * 60 * 24)
        ) + 1
      : null;

  const spotsLeft = trip.max_participants - (trip.current_participants || 0);

  // M024 — a sorozat időpontjai (minden időpont önálló túra; spec BR-M024-004/007, terv D02 #Np8RX, #s9YQ4F).
  type SeriesTrip = {
    id: string; slug: string; start_date: string | null; end_date: string | null;
    max_participants: number; current_participants: number | null; price_amount: number | null;
    price_currency: string | null; status: string; registration_deadline: string | null; require_approval: boolean;
  };
  const seriesTrips: SeriesTrip[] = trip.series_id
    ? ((await supabase
        .from("trips")
        .select("id, slug, start_date, end_date, max_participants, current_participants, price_amount, price_currency, status, registration_deadline, require_approval")
        .eq("series_id", trip.series_id)
        .is("deleted_at", null)
        .order("start_date", { ascending: true })).data ?? []) as SeriesTrip[]
    : [];
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);
  const OPEN_STATUSES: readonly string[] = OPEN_TRIP_STATUSES;
  const visitorDates = seriesTrips.filter(
    (s) => s.id === trip.id || (OPEN_STATUSES.includes(s.status) && (!s.start_date || s.start_date >= todayIso)),
  );
  const seriesIds = seriesTrips.map((s) => s.id);
  const [{ data: seriesApplicants }, { data: mySeriesApplications }] = await Promise.all([
    isOrganizer && seriesIds.length > 0
      ? supabase.from("trip_participants").select("trip_id").in("trip_id", seriesIds)
          .in("status", ["pending", "approved", "approved_pending_payment", "participant", "waitlisted"])
      : Promise.resolve({ data: [] as { trip_id: string }[] }),
    user && !isOrganizer && seriesIds.length > 1
      ? supabase.from("trip_participants").select("trip_id").eq("user_id", user.id).in("trip_id", seriesIds)
          .in("status", ["pending", "approved", "approved_pending_payment", "participant", "waitlisted"])
      : Promise.resolve({ data: [] as { trip_id: string }[] }),
  ]);
  const seriesDateFmt = new Intl.DateTimeFormat(dateLocale, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const seriesDateLabel = (s: { start_date: string | null; end_date: string | null }) => {
    if (!s.start_date) return "—";
    const text = s.end_date && s.end_date !== s.start_date
      ? seriesDateFmt.formatRange(new Date(s.start_date), new Date(s.end_date))
      : seriesDateFmt.format(new Date(s.start_date));
    return text.replace(/[\u00a0\u2009\u202f]/g, " ");
  };
  const seriesPriceLabel = (s: { price_amount: number | null; price_currency: string | null }) =>
    s.price_amount ? `${Number(s.price_amount).toFixed(0)} ${s.price_currency ?? ""}`.trim() : t("trips.detail.free");
  // UX-023: egy helyen eldöntve, hogy a túra fogad-e jelentkezést — a sorozat időpontjaira és
  // az adatlap saját gombjára is ugyanez a szabály érvényes.
  const now = new Date(nowIso);
  const seriesClosedReason = (s: SeriesTrip) =>
    applicationClosedReason(
      { status: s.status, registrationDeadline: s.registration_deadline, startDate: s.start_date, endDate: s.end_date },
      now,
    );
  const seriesClosed = (s: SeriesTrip) => seriesClosedReason(s) !== null;
  const applyClosedReason = applicationClosedReason(
    {
      status: trip.status,
      registrationDeadline: trip.registration_deadline as string | null,
      startDate: trip.start_date,
      endDate: trip.end_date,
    },
    now,
  );
  const seriesSpots = (s: SeriesTrip) => Math.max(0, s.max_participants - (s.current_participants || 0));
  const applicantCount = new Map<string, number>();
  for (const row of seriesApplicants ?? []) applicantCount.set(row.trip_id, (applicantCount.get(row.trip_id) ?? 0) + 1);
  const myAppliedIds = new Set((mySeriesApplications ?? []).map((row) => row.trip_id));
  const currentAsSeries: SeriesTrip = {
    id: trip.id, slug: trip.slug, start_date: trip.start_date, end_date: trip.end_date,
    max_participants: trip.max_participants, current_participants: trip.current_participants,
    price_amount: trip.price_amount, price_currency: trip.price_currency, status: trip.status,
    registration_deadline: trip.registration_deadline, require_approval: trip.require_approval,
  };
  const sectionSource = isOrganizer ? (seriesTrips.length > 0 ? seriesTrips : [currentAsSeries]) : visitorDates;
  const seriesRows: SeriesDateRow[] = sectionSource.map((s) => ({
    id: s.id,
    slug: s.slug,
    dateLabel: seriesDateLabel(s),
    priceLabel: seriesPriceLabel(s),
    spotsLeft: seriesSpots(s),
    closed: seriesClosed(s),
    isDraft: s.status === "draft",
    applicants: isOrganizer ? applicantCount.get(s.id) ?? 0 : undefined,
  }));
  const isSeriesVisible = visitorDates.length > 1;
  const applySeriesOptions: ApplySeriesOption[] | undefined = isSeriesVisible
    ? visitorDates.map((s) => ({
        tripId: s.id,
        slug: s.slug,
        dateLabel: seriesDateLabel(s),
        priceLabel: seriesPriceLabel(s),
        spotsLeft: seriesSpots(s),
        requireApproval: s.require_approval,
        closed: seriesClosed(s),
        applied: myAppliedIds.has(s.id),
      }))
    : undefined;

  // BR-M02-009: a lemondott túra az okkal és a szervező üzenetével jelenik meg, jelentkezni nem lehet.
  const isCancelled = trip.status === "cancelled";
  const cancelledReason = trip.cancelled_reason as CancellationReason | null;
  const cancelledMeta = isCancelled
    ? [
        trip.cancelled_at
          ? t("trips.deletion.cancelledOn", {
              date: new Date(trip.cancelled_at).toLocaleDateString(dateLocale, { year: "numeric", month: "long", day: "numeric" }),
            })
          : null,
        cancelledReason && CANCELLATION_REASON_LABEL[cancelledReason]
          ? t("trips.deletion.cancelledReason", { reason: t(CANCELLATION_REASON_LABEL[cancelledReason]) })
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  // FR-M02-010 / ND-SH-04: keresőknek szóló strukturált adat, csak nyilvános túrán.
  const structuredData = isTripPublic(trip)
    ? tripStructuredData(SITE_URL, {
          slug: trip.slug as string,
          title: trip.title as string,
          description:
            plainExcerpt(trip.short_description as string | null) ||
            plainExcerpt(typeof trip.description === "string" ? trip.description : null) ||
            (trip.title as string),
          imageUrl: (trip.cover_image_url as string | null) ?? tripOgImagePath(trip.slug as string, trip.updated_at as string | null),
          startDate: trip.start_date as string | null,
          endDate: trip.end_date as string | null,
          city: trip.location_city as string | null,
          region: trip.location_region as string | null,
          country: trip.location_country as string | null,
          priceAmount: trip.price_amount as number | null,
          priceCurrency: trip.price_currency as string | null,
          spotsLeft: Math.max(0, spotsLeft),
          registrationDeadline: trip.registration_deadline as string | null,
          organizerName: organizer?.display_name ?? null,
          organizerSlug: organizer?.slug ?? null,
          keywords: [categoryName, subDiscName],
        })
    : null;

  return (
    <main className="min-h-screen bg-slate-50 pb-20 lg:pb-0">
      {structuredData && <JsonLd data={structuredData} />}
      <div data-surface="night" className="contents">
        <AppHeader
          user={user ? { email: user.email ?? "", displayName: user.user_metadata?.full_name } : null}
        />
      </div>

      {/* HERO — Brand Guide v2 §5, Night régió a túra saját borítóképével.
          Terv: design/D02_Trip_Management.pen#KpgDv (1440), #M0RLZp (390, StickyActionBar). */}
      <section data-surface="night" className="relative overflow-hidden bg-canvas text-ink" data-testid="trip-hero">
        {trip.cover_image_url ? (
          <CoverImage src={trip.cover_image_url} sizes="100vw" priority />
        ) : (
          <div aria-hidden className="absolute inset-0 [background:radial-gradient(60%_80%_at_0%_0%,rgba(45,212,191,.12),transparent_70%)]" />
        )}
        <div aria-hidden className="absolute inset-0 bg-hero-scrim-mobile md:bg-hero-scrim" />
        {trip.cover_image_source === "user_upload" && (
          <span className="absolute right-4 top-16 z-10 rounded-full bg-glass px-2.5 py-1 text-[11px] font-semibold text-ink backdrop-blur-sm">
            <Icon name="camera" size={12} className="-mt-0.5 mr-1 inline" />{t("imagePicker.ownPhoto")}
          </span>
        )}
        {/* Felső sáv: Vissza + Megosztás (FR-M02-010; terv: #ScGu5 1440, #TWPUa 390) */}
        <div className="relative mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 pt-3 md:px-[120px]">
          <BackButtonNight fallback="/" label={t('common.back')} />
          {isTripPublic(trip) && (
            <ShareButton
              slug={slug}
              title={trip.title as string}
              imageUrl={trip.cover_image_url as string | null}
              metaLine={[startDate && (endDate && startDate !== endDate ? `${startDate} – ${endDate}` : startDate), [trip.location_city, trip.location_country].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
            />
          )}
        </div>
        <div className="relative mx-auto flex min-h-[300px] max-w-7xl flex-col justify-end gap-6 px-5 pb-8 pt-6 md:min-h-[460px] md:flex-row md:items-end md:justify-between md:px-[120px] md:pb-12">
          <div className="flex max-w-[760px] flex-col gap-3.5">
            <div className="flex flex-wrap items-center gap-2">
              {category && (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-chip bg-glass px-2.5 py-1 text-xs font-semibold text-ink backdrop-blur-sm">
                  {catDisplay && <span style={{ color: catDisplay.colorHex }} className="inline-flex"><Icon name={catDisplay.icon} size={14} /></span>}
                  {categoryName}{subDisc ? ` · ${subDiscName}` : ""}
                </span>
              )}
              {isCancelled && (
                <span className="inline-flex items-center gap-1.5 rounded-chip bg-(--color-warning-subtle) px-2.5 py-1 text-xs font-semibold text-(--color-warning-text)">
                  <Icon name="calendar" size={12} />
                  {t("trips.status.cancelled")}
                </span>
              )}
            </div>
            <h1 className="text-[30px] font-extrabold leading-[1.1] tracking-[-0.02em] text-ink text-balance md:text-hero-display">{trip.title}</h1>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-medium text-ink-body">
              <span className="inline-flex items-center gap-1.5">
                <Icon name="map-pin" size={16} className="text-ink-secondary" />
                {[trip.location_city, trip.location_country].filter(Boolean).join(", ")}
              </span>
              {startDate && (
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="calendar" size={16} className="text-ink-secondary" />
                  {startDate}{endDate && startDate !== endDate ? ` – ${endDate}` : ""}
                </span>
              )}
              {!isCancelled && (
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="users" size={16} className="text-ink-secondary" />
                  {spotsLeft > 0 ? `${spotsLeft} ${t("trips.detail.spotsLeft")}` : t("trips.detail.full")}
                </span>
              )}
            </p>
          </div>
          {/* Nincs ár és gomb a heróban: az oldalsó #trip-apply doboz (ár, Jelentkezem / állapot / Szerkesztés) egyszerre látszik vele — Norbert, 2026-11-02. Mobilon és tableten a ragadós sáv mutatja. */}
        </div>
      </section>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* ── Main Content (2 cols) ── */}
          <div className="lg:col-span-2 space-y-6">
            {isCancelled && (
              <TripCancelledBanner
                title={t("trips.deletion.cancelledTitle")}
                meta={cancelledMeta}
                message={(trip.cancellation_message as string | null) ?? null}
                organizerName={organizer?.display_name ?? null}
                note={t("trips.deletion.cancelledNote")}
              />
            )}
            {/* M22 FR-M22-010 — „Ebből az ötletből született” */}
            {bornFromIdea && (
              <Link href={`/ideas/${bornFromIdea.slug}`} className="flex items-center gap-2 rounded-xl border border-trevu-200 bg-trevu-50 px-4 py-2.5 text-sm font-medium text-trevu-800" data-testid="trip-born-from-idea">
                <Icon name="lightbulb" size={16} aria-hidden />{t("ideas.fromIdea.bornFrom", { title: bornFromIdea.title })}
              </Link>
            )}
            {/* Quick Info Bar */}
            <div className="flex flex-wrap gap-3 text-sm">
              {startDate && (
                <span className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-lg border border-navy-200">
                  <Icon name="calendar" size={15} className="text-navy-400" />
                  <span className="font-medium text-navy-700">
                    {startDate}
                    {endDate && startDate !== endDate ? ` → ${endDate}` : ""}
                  </span>
                  {dayCount && (
                    <span className="text-navy-400">
                      ({dayCount} {t("trips.detail.days")})
                    </span>
                  )}
                </span>
              )}
              <span className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-lg border border-navy-200" data-testid="trip-timezone-chip" title={t("calendar.section.localTimeChipHint")}>
                <Icon name="globe" size={15} className="text-trevu-700" />
                <span className="font-medium text-navy-700">{tripTzChip}</span>
              </span>
              {calendarBadges.map((b, i) => (
                <CalendarBadge key={`${b.kind}-${i}`} kind={b.kind} label={b.label} />
              ))}
              <span className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-lg border border-navy-200">
                <Icon name="map-pin" size={15} className="text-navy-400" />
                <span className="font-medium text-navy-700">
                  {[trip.location_city, trip.location_region, trip.location_country]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              {diffLevel && (
                <span
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border"
                  style={{
                    borderColor: diffLevel.color,
                    color: diffLevel.color,
                    backgroundColor: `color-mix(in srgb, ${diffLevel.color} 8%, transparent)`,
                  }}
                >
                  <span className="font-bold">{diffLabelText}</span>
                  <span className="opacity-60">({trip.difficulty}/5)</span>
                </span>
              )}
              <span className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-lg border border-navy-200">
                <Icon name="users" size={15} className="text-navy-400" />
                <span className="font-medium text-navy-700">
                  {trip.current_participants || 0}/{trip.max_participants} {t("trips.detail.guestsLabel")}
                </span>
                {totalStaff > 0 && (
                  <>
                    <span className="text-navy-300 mx-1">·</span>
                    <span className="font-medium text-emerald-700">
                      {filledStaff}/{totalStaff} {t("trips.detail.staffLabel")}
                    </span>
                  </>
                )}
              </span>
            </div>

            {/* M024 — Időpontok (látogató: több nyilvános időpontnál; szervező: mindig, „Új időpont”) */}
            {((isOrganizer && !isCancelled) || (!isOrganizer && isSeriesVisible)) && (
              <SeriesDatesSection
                rows={seriesRows}
                currentTripId={trip.id}
                isOrganizer={isOrganizer}
                organizer={
                  isOrganizer
                    ? {
                        tripId: trip.id,
                        title: trip.title,
                        currency: trip.price_currency || "EUR",
                        defaultMaxParticipants: trip.max_participants,
                        defaultPrice: trip.price_amount != null ? Number(trip.price_amount) : null,
                        durationDays: dayCount,
                        canDetach: seriesTrips.length > 1,
                      }
                    : null
                }
              />
            )}

            {/* Description */}
            <div className="bg-white rounded-2xl border border-navy-200 p-6">
              <h2 className="text-lg font-bold text-navy-900 mb-3">
                {t("trips.detail.description")}
              </h2>
              {trip.short_description && (
                <p className="text-trevu-700 font-medium mb-3">
                  {trip.short_description}
                </p>
              )}
              <div className="text-navy-600 leading-relaxed whitespace-pre-wrap">
                {trip.description}
              </div>
            </div>

            {/* M23 V1.1 — Naptár és időzóna (S11; design D02 KpgDv `YWRQn`) */}
            {calendarAlerts.length > 0 && (
              <div className="bg-white rounded-2xl border border-navy-200 p-6" data-testid="trip-calendar-section">
                <div className="mb-1 flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-bold text-navy-900">{t("calendar.section.title")}</h2>
                  {/* M211 — súgó (D21) */}
                  <TutorialHelp anchor="trip.calendar" />
                </div>
                <p className="text-xs text-navy-400 mb-4">
                  {tripCalendar?.viewer.country
                    ? t("calendar.section.viewerCalendar", { country: countryName(tripCalendar.viewer.country, locale) })
                    : t("calendar.section.noViewerCalendar")}
                </p>
                <CalendarAlerts items={calendarAlerts} />
              </div>
            )}

            {/* Category-Specific Details */}
            {paramDefs.length > 0 &&
              Object.keys(categoryDetails).length > 0 && (
                <div className="bg-white rounded-2xl border border-navy-200 p-6">
                  <h2 className="text-lg font-bold text-navy-900 mb-4">
                    {categoryName} {t("trips.detail.details")}
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {paramDefs.map((param) => {
                      const val = categoryDetails[param.parameter_key];
                      if (val === null || val === undefined || val === "")
                        return null;

                      const paramLabel =
                        (param.label_localized as Record<string, string>)?.[locale] ||
                        param.label;

                      return (
                        <div
                          key={param.parameter_key}
                          className="bg-navy-50 rounded-xl p-3"
                        >
                          <span className="text-xs text-navy-400 block mb-0.5">
                            {paramLabel}
                          </span>
                          <span className="text-sm font-semibold text-navy-800">
                            <DetailValue
                              value={val}
                              fieldType={param.field_type}
                              unit={param.unit}
                              options={param.options}
                              locale={locale}
                            />
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            {/* Tags */}
            {trip.tags && trip.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {trip.tags.map((tag: string) => (
                  <span
                    key={tag}
                    className="px-3 py-1 rounded-full bg-navy-100 text-navy-600 text-xs font-medium"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* ── Sidebar (1 col) ── */}
          <div className="space-y-4">
            {/* CTA Card */}
            <div id="trip-apply" className="scroll-mt-24 bg-white rounded-2xl border border-navy-200 p-6 space-y-4">
              {trip.price_amount ? (
                <div className="text-center">
                  <span className="text-3xl font-extrabold text-navy-900">
                    {trip.price_currency} {Number(trip.price_amount).toFixed(0)}
                  </span>
                  <span className="text-navy-400 text-sm"> / {t("trips.detail.perPerson")}</span>
                </div>
              ) : (
                <div className="text-center">
                  <span className="text-xl font-bold text-trevu-600">
                    {t("trips.detail.free")}
                  </span>
                  {trip.is_cost_sharing && (
                    <span className="block text-xs text-navy-400 mt-1">
                      {t("trips.detail.withCostSharing")}
                    </span>
                  )}
                </div>
              )}

              {!isCancelled && (
              <div className="text-center text-sm text-navy-500">
                <span
                  className={`font-bold ${spotsLeft > 0 ? "text-trevu-600" : "text-red-500"}`}
                >
                  {spotsLeft > 0
                    ? `${spotsLeft} ${t("trips.detail.spotsLeft")}`
                    : t("trips.detail.full")}
                </span>
                <span className="text-navy-300"> / {trip.max_participants}</span>
              </div>
              )}

              {!isOrganizer && isCancelled && (
                <p className="flex items-center justify-center gap-2 w-full min-h-[48px] rounded-trevu bg-slate-100 px-4 text-[15px] font-semibold text-navy-500">
                  <Icon name="lock" size={18} />
                  {t("trips.deletion.applyClosed")}
                </p>
              )}

              {!isOrganizer && !isCancelled && (
                <ApplyButton
                  tripId={trip.id}
                  tripSlug={slug}
                  seriesOptions={applySeriesOptions}
                  requireApproval={trip.require_approval}
                  spotsLeft={spotsLeft}
                  isAuthenticated={!!user}
                  participation={myParticipation as never}
                  closed={applyClosedReason !== null}
                  closedReason={applyClosedReason}
                />
              )}

              {isOrganizer && (
                <Link
                  href={`/trips/${slug}/edit`}
                  className="block w-full py-3 text-center bg-navy-100 text-navy-700 font-bold rounded-xl hover:bg-navy-200 transition-colors"
                >
                  {t("trips.detail.edit")}
                </Link>
              )}

              {/* M021 belépő: a jóváhagyott résztvevőnek a menetrend és a saját teendők (terv: D02 CLbUx) */}
              {!isOrganizer && ["approved", "approved_pending_payment", "participant"].includes((myParticipation as { status?: string } | null)?.status ?? "") && (
                <Link
                  href={`/trips/${slug}/participant`}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-navy-200 py-3 text-center font-bold text-navy-700 transition-colors hover:bg-navy-50"
                  data-testid="trip-participant-link"
                >
                  <Icon name="calendar" size={18} />
                  {t("timeline.entryLink")}
                </Link>
              )}

              {/* M03 belépő (NyK-10): a szervezőnek és a jóváhagyott résztvevőnek */}
              {(isOrganizer || ["approved", "participant"].includes((myParticipation as { status?: string } | null)?.status ?? "")) && (
                <Link
                  href={`/trips/${slug}/expenses`}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-navy-200 py-3 text-center font-bold text-navy-700 transition-colors hover:bg-navy-50"
                  data-testid="trip-expenses-link"
                >
                  <Icon name="wallet" size={18} />
                  {t("expenses.title")}
                </Link>
              )}
            </div>

            {/* Organizer Card */}
            {organizer && (
              <div className="bg-white rounded-2xl border border-navy-200 p-5">
                <h3 className="text-xs font-semibold text-navy-400 uppercase tracking-wider mb-3">
                  {t("trips.detail.organizer")}
                </h3>
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-trevu-600 text-white flex items-center justify-center font-bold text-sm">
                    {(organizer.display_name || "?").charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <span className="text-sm font-semibold text-navy-900">
                      {organizer.display_name || t("common.user")}
                    </span>
                    {organizer.subscription_tier &&
                      organizer.subscription_tier !== "free" && (
                        <span className="ml-1.5 text-xs bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded-full font-medium">
                          {organizer.subscription_tier}
                        </span>
                      )}
                    {organizer.slug && (
                      <span className="block text-xs text-navy-400">
                        @{organizer.slug}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Public Crew Card — only when there are crew positions */}
            {crewPositions.length > 0 && (
              <div className="bg-white rounded-2xl border border-navy-200 p-5 space-y-3">
                <h3 className="text-base font-bold text-navy-900">
                  {t("trips.detail.crewCardTitle")}
                </h3>

                {teamTotal > 0 && (
                  <div className="flex items-center gap-2 rounded-md bg-emerald-50 text-emerald-700 px-3 py-2 text-xs font-semibold">
                    <Icon name="users" size={14} />
                    <span>
                      {t("trips.detail.teamSetup")
                        .replace("{guests}", String(totalGuests))
                        .replace("{staff}", String(totalStaff))
                        .replace("{total}", String(teamTotal))}
                    </span>
                  </div>
                )}

                <ul className="space-y-3">
                  {crewPositions.map((pos: { id: string; role_name: string; spots: number; filled_spots: number }) => {
                    const filled = pos.filled_spots ?? 0;
                    const total = pos.spots ?? 0;
                    const ratio = total > 0 ? filled / total : 0;
                    const pct = Math.min(100, Math.round(ratio * 100));
                    const barColor =
                      ratio >= 1 ? "var(--color-success)" : ratio > 0 ? "var(--color-rating)" : "var(--color-border-strong)";
                    return (
                      <li key={pos.id} className="space-y-1.5">
                        <div className="flex justify-between text-sm">
                          <span className="font-semibold text-navy-900">{pos.role_name}</span>
                          <span className="text-navy-400 text-xs tabular-nums">{filled}/{total}</span>
                        </div>
                        <div className="h-2 rounded-full bg-navy-100 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {!isOrganizer && !isCancelled && crewPositions.some((p: { spots: number; filled_spots: number }) => (p.filled_spots ?? 0) < (p.spots ?? 0)) && (
                  <div className="pt-1 text-sm font-semibold text-emerald-600">
                    {t("trips.detail.applyForPosition")}
                  </div>
                )}
                {crewPositions.every((p: { spots: number; filled_spots: number }) => (p.filled_spots ?? 0) >= (p.spots ?? 0)) && (
                  <div className="pt-1 text-xs text-navy-400">
                    {t("trips.detail.allPositionsFilled")}
                  </div>
                )}
              </div>
            )}

            {/* Trip Meta */}
            <div className="bg-white rounded-2xl border border-navy-200 p-5 space-y-3 text-sm">
              <h3 className="text-xs font-semibold text-navy-400 uppercase tracking-wider">
                {t("trips.detail.details")}
              </h3>
              <div className="flex justify-between">
                <span className="text-navy-500">{t("trips.wizard.visibility")}</span>
                <span className="font-medium text-navy-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name={trip.visibility === "public" ? "globe" : trip.visibility === "followers_only" ? "users" : "lock"} size={14} />
                    {trip.visibility === "public"
                      ? t("trips.wizard.visPublic")
                      : trip.visibility === "followers_only"
                        ? t("trips.wizard.visFollowers")
                        : t("trips.wizard.visPrivate")}
                  </span>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-navy-500">{t("trips.detail.approval")}</span>
                <span className="font-medium text-navy-700">
                  {trip.require_approval
                    ? t("trips.detail.required")
                    : t("trips.detail.automatic")}
                </span>
              </div>
              {trip.registration_deadline && (
                <div className="flex justify-between">
                  <span className="text-navy-500">{t("trips.wizard.registrationDeadline")}</span>
                  <span className="font-medium text-navy-700 text-right">
                    {trip.registration_deadline_date && deadlineInstant
                      ? (
                        <DualTime
                          primary={t("trips.detail.registrationDeadlineUntil", {
                            date: formatLocalDate(String(trip.registration_deadline_date), dateLocale),
                            timezone: trip.timezone || "UTC",
                          })}
                          secondary={deadlineInstant.secondary}
                          dayShift={deadlineInstant.dayShift}
                          viewerLabel={t("calendar.section.viewerLabel")}
                          dayShiftLabel={deadlineInstant.dayShift ? t("calendar.section.dayShift", { shift: `${deadlineInstant.dayShift > 0 ? "+" : ""}${deadlineInstant.dayShift}` }) : undefined}
                        />
                      )
                      : new Date(trip.registration_deadline).toLocaleDateString(dateLocale, { timeZone: "UTC" })}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* StickyActionBar — Night, csak mobilon (Brand Guide v2 §6, UX-004; terv: #M0RLZp) */}
      {!isCancelled && (
        <div data-surface="night" className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-between gap-3 border-t border-line bg-[rgba(15,23,42,.92)] px-4 pb-[env(safe-area-inset-bottom)] backdrop-blur-[10px] lg:hidden" data-testid="trip-sticky-bar">
          <div className="flex flex-col">
            <span className="text-base font-semibold text-ink">
              {trip.price_amount ? `${Number(trip.price_amount).toFixed(0)} ${trip.price_currency} / ${t("trips.detail.perPerson")}` : t("trips.detail.free")}
            </span>
            <span className="text-xs text-ink-muted">
              {spotsLeft > 0 ? `${spotsLeft} ${t("trips.detail.spotsLeft")}` : t("trips.detail.full")}
              {isSeriesVisible ? ` · ${seriesDateLabel(trip)}` : ""}
            </span>
          </div>
          {/* Meglévő jelentkezésnél az állapot látszik, nem a „Jelentkezem” (a fenti doboz is ezt mutatja) */}
          {stickyStatusKey ? (
            <a href="#trip-apply" className="inline-flex h-11 items-center rounded-trevu border border-line px-5 text-sm font-semibold text-ink" data-testid="trip-sticky-status">
              {tr(`trips.participantStatus.${stickyStatusKey}`)}
            </a>
          ) : (
            <a href="#trip-apply" className="inline-flex h-11 items-center rounded-trevu bg-accent px-5 text-sm font-semibold text-accent-on">
              {isOrganizer ? t("trips.detail.edit") : t("trips.detail.apply")}
            </a>
          )}
        </div>
      )}
    </main>
  );
}

// ── Helper Components ──

// Currently unused — kept for the status column planned on this screen.
function _TripStatusBadge({ status, t }: { status: string; t: (key: string) => string }) {
  const config: Record<string, { bg: string; text: string; key: string }> = {
    draft: { bg: "bg-navy-100", text: "text-navy-600", key: "trips.status.draft" },
    published: { bg: "bg-trevu-50", text: "text-trevu-700", key: "trips.status.published" },
    registration_open: { bg: "bg-green-50", text: "text-green-700", key: "trips.status.registrationOpen" },
    active: { bg: "bg-blue-50", text: "text-blue-700", key: "trips.status.active" },
    completed: { bg: "bg-navy-100", text: "text-navy-600", key: "trips.status.completed" },
    cancelled: { bg: "bg-red-50", text: "text-red-600", key: "trips.status.cancelled" },
    archived: { bg: "bg-navy-50", text: "text-navy-400", key: "trips.status.archived" },
  };
  const c = config[status] || config.draft;
  return (
    <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${c.bg} ${c.text}`}>
      {t(c.key)}
    </span>
  );
}

function DetailValue({
  value,
  fieldType,
  unit,
  options,
  locale,
}: {
  value: unknown;
  fieldType: string;
  unit: string | null;
  options: ParameterDisplayOption[];
  locale: string;
}) {
  if (typeof value === "boolean") {
    return value ? <Icon name="check-circle-2" size={16} className="text-emerald-600" label={createT(locale as Locale)("common.yes")} /> : <Icon name="x-circle" size={16} className="text-red-500" label={createT(locale as Locale)("common.no")} />;
  }
  return <>{formatParameterValue(value, fieldType, unit, options, locale)}</>;
}
