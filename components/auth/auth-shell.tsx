import Link from "next/link"

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)]">
      <aside className="relative hidden overflow-hidden bg-[#1c1914] text-[#f4efe6] lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #e8dcc8 1px, transparent 1px), linear-gradient(to bottom, #e8dcc8 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -left-24 top-16 size-[28rem] rounded-full bg-[#c47a3a]/25 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 bottom-0 size-[22rem] rounded-full bg-[#8aa36b]/20 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between px-10 py-8">
          <Link
            href="/"
            className="font-heading text-2xl tracking-tight text-[#f4efe6] transition hover:opacity-85"
          >
            NextDesk
          </Link>
          <span className="rounded-full border border-[#f4efe6]/15 bg-[#f4efe6]/5 px-3 py-1 text-[11px] uppercase tracking-[0.22em] text-[#f4efe6]/70">
            Workspace OS
          </span>
        </div>

        <div className="relative z-10 max-w-lg px-10">
          <p className="mb-4 text-[11px] uppercase tracking-[0.28em] text-[#d7b48a]">
            A quieter way to start the day
          </p>
          <h2 className="font-heading text-5xl leading-[1.06] tracking-tight">
            Your desk, already cleared.
          </h2>
          <p className="mt-5 max-w-md text-base leading-7 text-[#f4efe6]/70">
            Sign in with your email or Google account to step straight into your
            protected NextDesk workspace.
          </p>

          <div className="mt-10 rounded-2xl border border-[#f4efe6]/12 bg-[#f4efe6]/[0.04] p-5 backdrop-blur-sm">
            <div className="flex items-center justify-between text-xs text-[#f4efe6]/60">
              <span>Protected workspace</span>
              <span className="inline-flex items-center gap-1.5 text-[#a9c487]">
                <span className="size-1.5 rounded-full bg-[#a9c487]" />
                Session verified
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-left">
              <div className="rounded-xl border border-[#f4efe6]/10 bg-[#1c1914]/50 p-3">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#f4efe6]/50">
                  Access
                </p>
                <p className="mt-1 text-sm font-medium text-[#f4efe6]">
                  Email &amp; Google OAuth
                </p>
              </div>
              <div className="rounded-xl border border-[#f4efe6]/10 bg-[#1c1914]/50 p-3">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#f4efe6]/50">
                  Profiles
                </p>
                <p className="mt-1 text-sm font-medium text-[#f4efe6]">
                  Postgres + RLS
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 px-10 py-8 text-xs text-[#f4efe6]/45">
          Secured by Supabase Auth &amp; Next.js route protection
        </div>
      </aside>

      <main className="relative flex min-h-dvh flex-col bg-[#f7f3ec]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "radial-gradient(#cbbfae 0.6px, transparent 0.6px)",
            backgroundSize: "18px 18px",
          }}
        />
        <div className="relative z-10 flex items-center justify-between px-6 py-6 lg:hidden">
          <Link href="/" className="font-heading text-xl text-[#1c1914]">
            NextDesk
          </Link>
          <span className="text-[11px] uppercase tracking-[0.2em] text-[#8a7a64]">
            Workspace OS
          </span>
        </div>
        <div className="relative z-10 flex flex-1 items-center justify-center px-5 py-8 sm:px-10">
          <div className="w-full max-w-[440px] rounded-3xl border border-[#1c1914]/10 bg-white/85 p-7 shadow-[0_24px_60px_-28px_rgba(28,25,20,0.18)] backdrop-blur-sm sm:p-9">
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}
