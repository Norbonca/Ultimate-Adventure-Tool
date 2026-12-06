/**
 * Saját 404-oldal (UX-022).
 *
 * Eddig nem volt `not-found.tsx` az alkalmazásban, ezért minden `notFound()`
 * hívás a Next.js beépített, angol nyelvű „This page could not be found”
 * oldalára esett: fejléc, márka, nyelv és visszaút nélkül. Ez a leggyakrabban
 * akkor jött elő, amikor a felhasználó olyan túrára jutott, amelyet a
 * sorszintű szabályok elrejtenek előle.
 *
 * A szöveg szándékosan két esetet fed le egyszerre: a cím nem létezik, vagy a
 * túra már nem látható. A kiszolgáló a kettőt nem tudja megkülönböztetni — a
 * lekérdezés egyszerűen nem ad sort —, ezért nem ígérünk pontosabb okot.
 *
 * Terv: D26 — Nem található oldal (404), Claude Design vászon.
 */
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Icon } from "@/components/Icon";
import { getServerT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export default async function NotFound() {
  const { t } = await getServerT();
  let user: { email: string; displayName?: string } | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    user = data.user
      ? { email: data.user.email ?? "", displayName: data.user.user_metadata?.full_name }
      : null;
  } catch {
    // A 404 akkor is jelenjen meg, ha a munkamenet nem olvasható.
    user = null;
  }

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-6 py-16 md:flex-row md:items-center md:gap-24 md:py-24">
        <div className="flex max-w-xl flex-col gap-6">
          <p className="font-mono text-[13px] font-medium uppercase tracking-[0.18em] text-ink-muted">
            {t("notFound.kicker")}
          </p>
          {/* A terep témában a h1 betűje, verzálja és sorköze a témarétegből jön (globals.css). */}
          <h1 className="text-4xl text-ink md:text-6xl">
            {t("notFound.title")}
          </h1>
          <p className="text-lg leading-relaxed text-ink-secondary">{t("notFound.body")}</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/"
              className="inline-flex min-h-[48px] items-center gap-2.5 bg-accent px-7 text-base font-bold text-accent-on"
            >
              {t("nav.discover")}
              <Icon name="arrow-right" size={18} />
            </Link>
            <Link
              href="/get-started"
              className="inline-flex min-h-[48px] items-center border border-line-strong px-6 text-base font-semibold text-ink"
            >
              {t("nav.getStarted")}
            </Link>
          </div>
          <p className="border-t border-line pt-5 text-[15px] leading-relaxed text-ink-muted">
            {t("notFound.hint")}
          </p>
        </div>

        <div
          aria-hidden="true"
          data-surface="night"
          className="relative hidden h-[360px] w-[360px] shrink-0 items-center justify-center bg-canvas md:flex"
        >
          <span className="text-[150px] leading-none text-accent" style={{ fontFamily: "var(--font-family-heading)" }}>404</span>
          <span className="absolute inset-x-0 bottom-0 h-1.5 bg-accent" />
        </div>
      </main>
    </>
  );
}
