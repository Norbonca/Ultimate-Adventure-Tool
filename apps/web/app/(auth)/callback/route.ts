import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { safeRedirect } from "@/lib/safe-redirect";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // UX-025: a belépési linkek `redirect` néven adják át a célt; a `next` a korábbi alak.
  const next = safeRedirect(searchParams.get("redirect") ?? searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Ha valami hiba történt, vissza a login-ra
  return NextResponse.redirect(`${origin}/login?error=auth_callback_error`);
}
