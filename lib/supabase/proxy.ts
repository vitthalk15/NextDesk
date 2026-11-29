import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

function applySession(from: NextResponse, to: NextResponse) {
  for (const cookie of from.cookies.getAll()) {
    to.cookies.set(cookie)
  }
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(header)
    if (value) to.headers.set(header, value)
  }
  return to
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value)
          )
        },
      },
    }
  )

  // Do not run code between createServerClient and getClaims().
  const { data } = await supabase.auth.getClaims()
  const userId = data?.claims?.sub as string | undefined
  const path = request.nextUrl.pathname

  const isAuthPage = path === "/sign-in" || path === "/sign-up"
  const isProtected = path === "/dashboard" || path.startsWith("/dashboard/")

  if (isProtected && !userId) {
    const url = request.nextUrl.clone()
    url.pathname = "/sign-in"
    url.search = ""
    const nextTarget = `${path}${request.nextUrl.search}`
    url.searchParams.set("next", nextTarget)
    return applySession(supabaseResponse, NextResponse.redirect(url))
  }

  if (isAuthPage && userId) {
    const url = request.nextUrl.clone()
    url.pathname = "/dashboard"
    url.search = ""
    return applySession(supabaseResponse, NextResponse.redirect(url))
  }

  return supabaseResponse
}
