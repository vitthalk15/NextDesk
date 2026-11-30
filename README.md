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

Apply the SQL migrations in `supabase/migrations/` to your Supabase project (`supabase db push` or via the Supabase SQL Editor).

## Deployment Notes (Upload Limits)

- `next.config.ts` sets `experimental.serverActions.bodySizeLimit: "6mb"` so Server Action uploads up to the **5 MB** resume limit (plus multipart overhead) are accepted by Next.js.
- **Platform request-size caps**: Managed serverless platforms such as Vercel enforce a **4.5 MB** platform request body limit on serverless functions that cannot be raised via `next.config.ts`. For production deployments expecting 4.5–5 MB uploads through Server Actions, deploy on a Node.js host/proxy configured for >= 6 MB bodies or ensure uploaded resumes remain under 4.3 MB on Vercel.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.
