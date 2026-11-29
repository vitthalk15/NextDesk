import { type EmailOtpType } from "@supabase/supabase-js"
import { type NextRequest, NextResponse } from "next/server"
import { getSafeRedirectUrl } from "@/lib/auth/safe-redirect"
import { createClient } from "@/lib/supabase/server"

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const token_hash = searchParams.get("token_hash")
  const type = searchParams.get("type") as EmailOtpType | null
  const code = searchParams.get("code")
  const requestOrigin = request.nextUrl.origin
  const redirectUrl = getSafeRedirectUrl(searchParams.get("next"), requestOrigin)

  const supabase = await createClient()

  if (token_hash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash })
    if (!error) {
      return NextResponse.redirect(redirectUrl)
    }
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(redirectUrl)
    }
  }

  const errorRedirectUrl = request.nextUrl.clone()
  errorRedirectUrl.pathname = "/sign-in"
  errorRedirectUrl.search = ""
  errorRedirectUrl.hash = ""
  errorRedirectUrl.searchParams.set("error", "confirm")
  return NextResponse.redirect(errorRedirectUrl)
}
