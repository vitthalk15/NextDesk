"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { getSafeNextPath } from "@/lib/auth/safe-redirect"
import { createClient } from "@/lib/supabase/client"

type AuthMode = "sign-in" | "sign-up"

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden>
      <path
        fill="#EA4335"
        d="M12 10.2v3.6h5.1c-.2 1.2-.9 2.3-1.9 3l3.1 2.4c1.8-1.7 2.9-4.1 2.9-7 0-.7-.1-1.3-.2-1.9H12z"
      />
      <path
        fill="#34A853"
        d="M6.6 14.4l-.9.7-2.5 2C4.8 20.2 8.1 22.2 12 22.2c2.7 0 5-.9 6.7-2.4l-3.1-2.4c-.9.6-2 1-3.6 1-2.7 0-5-1.8-5.8-4.3z"
      />
      <path
        fill="#4A90E2"
        d="M3.2 7c-.7 1.3-1 2.7-1 4.2s.3 2.9 1 4.2c0 .1 3.4-2.6 3.4-2.6-.2-.6-.3-1.2-.3-1.6 0-.6.1-1.1.3-1.6z"
      />
      <path
        fill="#FBBC05"
        d="M12 5.8c1.5 0 2.8.5 3.8 1.5l2.8-2.8C16.9 2.8 14.7 1.8 12 1.8 8.1 1.8 4.8 3.8 3.2 7L6.6 9.6C7 7.1 9.3 5.8 12 5.8z"
      />
    </svg>
  )
}

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = getSafeNextPath(searchParams.get("next"))
  const paramError = searchParams.get("error")
  const hasExplicitNext = searchParams.has("next")
  const nextQuery = hasExplicitNext
    ? `?next=${encodeURIComponent(nextPath)}`
    : ""

  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState<"form" | "google" | "resend" | null>(
    null
  )
  const [awaitingEmailConfirmation, setAwaitingEmailConfirmation] =
    useState(false)
  const [message, setMessage] = useState<string | null>(
    paramError === "oauth"
      ? "Google sign-in did not complete. Please try again or use email."
      : paramError === "confirm"
        ? "That confirmation link is invalid or expired. Try signing up or requesting a new link."
        : null
  )
  const [tone, setTone] = useState<"error" | "success">("error")

  const isSignUp = mode === "sign-up"
  const supabase = useMemo(() => createClient(), [])

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending("form")
    setMessage(null)
    setAwaitingEmailConfirmation(false)

    const trimmedEmail = email.trim()
    const trimmedName = fullName.trim()

    if (isSignUp) {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: { full_name: trimmedName },
          emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(nextPath)}`,
        },
      })

      setPending(null)

      if (error) {
        setTone("error")
        setMessage(error.message)
        return
      }

      if (!data.session) {
        setAwaitingEmailConfirmation(true)
        setTone("success")
        setMessage(
          `Confirmation link sent to ${trimmedEmail}. Verify your inbox to enter your dashboard.`
        )
        return
      }

      const safeDestination = getSafeNextPath(
        searchParams.get("next"),
        window.location.origin
      )
      router.replace(safeDestination)
      router.refresh()
      return
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    })
    setPending(null)

    if (error) {
      setTone("error")
      setMessage(error.message)
      return
    }

    const safeDestination = getSafeNextPath(
      searchParams.get("next"),
      window.location.origin
    )
    router.replace(safeDestination)
    router.refresh()
  }

  async function onResendConfirmation() {
    const trimmedEmail = email.trim()
    if (!trimmedEmail) return

    setPending("resend")
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: trimmedEmail,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(nextPath)}`,
      },
    })
    setPending(null)

    if (error) {
      setTone("error")
      setMessage(error.message)
      return
    }

    setTone("success")
    setMessage(`A fresh confirmation email was sent to ${trimmedEmail}.`)
  }

  async function onGoogle() {
    setPending("google")
    setMessage(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
      },
    })
    if (error) {
      setPending(null)
      setTone("error")
      setMessage(
        error.message.toLowerCase().includes("not enabled")
          ? "Google sign-in is not enabled on this Supabase project yet. Enable Google under Authentication → Providers in your Supabase Dashboard."
          : error.message
      )
    }
  }

  return (
    <div className="w-full">
      <div
        role="tablist"
        aria-label="Authentication mode"
        className="mb-7 grid grid-cols-2 rounded-full border border-[#1c1914]/10 bg-[#f7f3ec] p-1"
      >
        <Link
          href={`/sign-in${nextQuery}`}
          role="tab"
          aria-selected={!isSignUp}
          className={
            !isSignUp
              ? "rounded-full bg-[#168BFF] px-3 py-2 text-center text-xs font-medium text-white shadow-xs transition"
              : "rounded-full px-3 py-2 text-center text-xs font-medium text-[#5c5348] transition hover:text-[#1c1914]"
          }
        >
          Sign in
        </Link>
        <Link
          href={`/sign-up${nextQuery}`}
          role="tab"
          aria-selected={isSignUp}
          className={
            isSignUp
              ? "rounded-full bg-[#168BFF] px-3 py-2 text-center text-xs font-medium text-white shadow-xs transition"
              : "rounded-full px-3 py-2 text-center text-xs font-medium text-[#5c5348] transition hover:text-[#1c1914]"
          }
        >
          Create account
        </Link>
      </div>

      <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.24em] text-[#8a7a64]">
        {isSignUp ? "New workspace" : "Welcome back"}
      </p>
      <h1 className="font-heading text-[2.25rem] leading-none tracking-tight text-[#1c1914]">
        {isSignUp ? "Set up your desk." : "Open your desk."}
      </h1>
      <p className="mt-2.5 text-sm leading-6 text-[#5c5348]">
        {isSignUp
          ? "Create an account with email or continue with Google."
          : "Sign in with your email and password, or use Google."}
      </p>

      <button
        type="button"
        onClick={onGoogle}
        disabled={pending !== null}
        className="mt-6 flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-full border border-[#1c1914]/12 bg-[#fcfaf6] text-sm font-medium text-[#1c1914] shadow-[0_1px_0_rgba(28,25,20,0.04)] transition hover:border-[#1c1914]/25 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1914]/25 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending === "google" ? <Spinner className="size-4" /> : <GoogleMark />}
        Continue with Google
      </button>

      <div className="my-6 flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-[#8a7a64]">
        <span className="h-px flex-1 bg-[#1c1914]/10" />
        or with email
        <span className="h-px flex-1 bg-[#1c1914]/10" />
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        {isSignUp ? (
          <div className="space-y-1.5">
            <Label htmlFor="fullName" className="text-[13px] text-[#3f3a33]">
              Full name
            </Label>
            <Input
              id="fullName"
              name="fullName"
              autoComplete="name"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="h-11 rounded-xl border-[#1c1914]/12 bg-[#fcfaf6] px-3.5 text-sm text-[#1c1914] placeholder:text-[#9c8e7a] focus-visible:border-[#1c1914]/35 focus-visible:bg-white focus-visible:ring-[#1c1914]/15 md:text-sm"
              placeholder="Ada Lovelace"
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-[13px] text-[#3f3a33]">
            Email address
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-11 rounded-xl border-[#1c1914]/12 bg-[#fcfaf6] px-3.5 text-sm text-[#1c1914] placeholder:text-[#9c8e7a] focus-visible:border-[#1c1914]/35 focus-visible:bg-white focus-visible:ring-[#1c1914]/15 md:text-sm"
            placeholder="you@studio.com"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" className="text-[13px] text-[#3f3a33]">
              Password
            </Label>
            {isSignUp ? (
              <span className="text-[11px] text-[#8a7a64]">
                Minimum 6 characters
              </span>
            ) : null}
          </div>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={isSignUp ? "new-password" : "current-password"}
              required
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-11 rounded-xl border-[#1c1914]/12 bg-[#fcfaf6] px-3.5 pr-16 text-sm text-[#1c1914] placeholder:text-[#9c8e7a] focus-visible:border-[#1c1914]/35 focus-visible:bg-white focus-visible:ring-[#1c1914]/15 md:text-sm"
              placeholder={isSignUp ? "Create a password" : "Enter your password"}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-xs font-medium text-[#8a7a64] transition hover:text-[#1c1914]"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        {message ? (
          <div
            role={tone === "error" ? "alert" : "status"}
            className={
              tone === "success"
                ? "rounded-2xl border border-[#385127]/15 bg-[#e7f0dc] px-3.5 py-2.5 text-sm text-[#385127]"
                : "rounded-2xl border border-[#8a3a28]/15 bg-[#f8e4dc] px-3.5 py-2.5 text-sm text-[#8a3a28]"
            }
          >
            <p>{message}</p>
            {awaitingEmailConfirmation ? (
              <button
                type="button"
                onClick={onResendConfirmation}
                disabled={pending !== null}
                className="mt-2 cursor-pointer text-xs font-semibold underline underline-offset-4 hover:opacity-80 disabled:opacity-50"
              >
                {pending === "resend"
                  ? "Sending..."
                  : "Resend confirmation email"}
              </button>
            ) : null}
          </div>
        ) : null}

        <Button
          type="submit"
          disabled={pending !== null}
          className="h-11 w-full cursor-pointer rounded-full bg-[#168BFF] text-sm font-medium text-white transition hover:bg-[#0f7ae5] disabled:opacity-60"
        >
          {pending === "form" ? <Spinner className="size-4" /> : null}
          {isSignUp ? "Create account" : "Sign in to dashboard"}
        </Button>
      </form>

      <p className="mt-7 text-center text-xs text-[#6d6254]">
        {isSignUp ? (
          <>
            Already have a NextDesk account?{" "}
            <Link
              href={`/sign-in${nextQuery}`}
              className="font-medium text-[#1c1914] underline underline-offset-4"
            >
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to NextDesk?{" "}
            <Link
              href={`/sign-up${nextQuery}`}
              className="font-medium text-[#1c1914] underline underline-offset-4"
            >
              Create an account
            </Link>
          </>
        )}
      </p>
    </div>
  )
}
