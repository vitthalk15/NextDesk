import Link from "next/link"

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#f7f3ec] text-[#1c1914]">
      <header className="flex items-center justify-between px-6 py-6 sm:px-10">
        <p className="font-heading text-2xl tracking-tight">NextDesk</p>
        <div className="flex items-center gap-3">
          <Link
            href="/sign-in"
            className="rounded-full px-4 py-2 text-sm font-medium text-[#1c1914] transition hover:bg-[#1c1914]/5"
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className="rounded-full bg-[#0969DA] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#0550AE]"
          >
            Create account
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 pb-24 sm:px-10">
        <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-[#8a7a64]">
          Workspace OS
        </p>
        <h1 className="mt-4 font-heading text-5xl leading-[1.05] tracking-tight sm:text-6xl">
          A calmer place to sit down and work.
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-8 text-[#5c5348]">
          NextDesk is your signed-in home for the day. Sign in with email or
          Google to open the dashboard.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/sign-up"
            className="inline-flex h-11 items-center rounded-full bg-[#0969DA] px-5 text-sm font-medium text-white transition hover:bg-[#0550AE]"
          >
            Get started
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center rounded-full border border-[#1c1914]/15 bg-white px-5 text-sm font-medium text-[#1c1914] transition hover:bg-white/80"
          >
            Go to dashboard
          </Link>
        </div>
      </main>
    </div>
  )
}
