This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Requirements

- **Node.js**: `>= 22.0.0` (declared in `package.json` `engines` and `.nvmrc`, required by `@google/genai`).

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Your Supabase publishable key
- `GOOGLE_GENERATIVE_AI_API_KEY` — Server-only Google Gemini API key for AI resume parsing (never expose as `NEXT_PUBLIC_*`)
- `GEMINI_MODEL` — Optional Gemini model override (defaults to `gemini-3.1-flash-lite`)

## Database Migrations

Configuring `.env.local` connects the Next.js application to your Supabase project at runtime, but it does **not** link the Supabase CLI for schema deployments.

To deploy the SQL migrations in `supabase/migrations/` to a hosted Supabase project from a fresh checkout:

1. Install and authenticate with the Supabase CLI (if you haven't already):

```bash
npm install -g supabase
supabase login
```

2. Link your local repository to your hosted Supabase project ref:

```bash
supabase link --project-ref <project-ref>
```

3. Push all pending migrations in `supabase/migrations/` to the remote database:

```bash
supabase db push --remote
```

Alternatively, you can review and apply the SQL files in `supabase/migrations/` directly in the Supabase Dashboard SQL Editor.

## Deployment Notes (Upload Limits)

- `next.config.ts` sets `experimental.serverActions.bodySizeLimit: "6mb"` so Next.js accepts Server Action resume uploads up to the **5 MB** limit (plus multipart form overhead).
- **Hosting platform request limits**: `next.config.ts` does not override upstream platform body caps.
  - On standard Vercel deployments using default Serverless Function limits, request bodies are capped at **4.5 MB**—keep uploaded resumes **under 4.3 MB** unless configured otherwise.
  - On eligible Vercel Node.js deployments, you can support the full **5 MB** upload limit by configuring **4 GB** of function memory and setting the opt-in environment variable `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1` (subject to Vercel plan and runtime eligibility).
  - On self-hosted Node.js deployments, ensure any reverse proxy (e.g., Nginx, Cloudflare) also allows bodies `>= 6 MB`.

## Resume Privacy & Data Handling

- **AI Resume Processing**: Extracted text from uploaded PDF/DOCX resumes (including contact information, links, work history, education, skills, projects, and certifications needed to populate your profile) is sent server-side to Google Gemini via `GOOGLE_GENERATIVE_AI_API_KEY`. Standard US SSN-like patterns (`XXX-XX-XXXX`) are redacted before transmission. API retention and training/handling policies are governed by your configured Google Gemini API plan and Google API terms.
- **Storage & Deletion Semantics**: Uploaded resume files are stored in the private `resumes` Supabase Storage bucket under user-scoped paths. Deleting a resume removes the object from Supabase Storage and deletes the `resumes` metadata record via recoverable two-phase deletion, while intentionally preserving your edited profile and profile collections (`work_experiences`, `educations`, `skills`, `projects`, `certifications`).
- **Provider retention**: Deleting a resume in NextDesk does not delete copies Google may already have retained from the Gemini API call. Retention follows the Google API terms for the configured key. NextDesk does not claim provider-side deletion.
- **Brave Search**: Live job search sends only the confirmed role, location, job type, top skills, and selected platform site filters. The API key stays on the server. Each outbound Brave HTTP request, including a retry, consumes one unit from fixed budgets of 8 requests per user per hour and 120 requests globally per hour. Apply `supabase/migrations/20261207140000_fix_brave_budget_fixed_limits.sql` before production search. A missing or invalid budget result denies the request.

## Checks

```bash
npm ci
npx tsc --noEmit
npm run lint
npm test
npm run build
```

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.
