# Fresh For Less Cleaning Services — Website & Marketplace

## Project Overview
Marketing website and multi-service cleaning marketplace for **Fresh For Less
Cleaning Services**, live at `www.freshforlesscleaningservices.co.uk`.

Do not confuse this with **Fresh For Less Carpet Cleaning** (`~/Fresh For Less
Carpet`, repo `swilbraham/Fresh-for-less`, domain
`freshforlesscarpetcleaning.co.uk`). That is a separate single-trade site with
its own marketplace and its own database. This marketplace was adapted from it;
the two share no code, no deployment and no data.

## Tech Stack
- **Framework:** Next.js 16 (App Router, server-rendered on Vercel)
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4 (`@theme` directive, `@tailwindcss/postcss`)
- **Animations:** Framer Motion
- **Font:** Inter (via `next/font/google`)
- **Database:** Neon Postgres in production, PGlite locally

## Commands
```bash
npm run dev      # Dev server; creates .data/marketplace (embedded Postgres)
npm run build    # Production build
npm run start    # Serve production build
npm run lint     # Run ESLint
```

## Marketing site
```
src/
├── app/
│   ├── globals.css          # Tailwind imports, @theme colour tokens, base styles
│   ├── layout.tsx           # Root layout with metadata and font setup
│   └── page.tsx             # Homepage — assembles all sections
└── components/
    ├── AnimatedSection.tsx   # Scroll-triggered animation wrapper
    ├── Navbar.tsx            # Fixed navbar with scroll-aware styling + mobile menu
    ├── Footer.tsx            # Site footer with links and contact info
    ├── QuoteModal.tsx        # Quote request form modal
    ├── WhatsAppButton.tsx
    └── sections/             # Hero, PainPoints, Benefits, Process,
                              # Testimonials, Pricing, FAQ, About, FinalCTA
```

Section components are client components (`"use client"`) because they use
Framer Motion. The `QuoteModal` is controlled by `page.tsx` state and passed via
`onQuoteClick` props. The Navbar transitions from transparent to frosted glass on
scroll.

## Marketplace (/book, /pro, /admin)

A UK-wide marketplace covering **five trades**: carpet & upholstery, oven,
general cleaning, gutter and window cleaning. Customers get an instant fixed
price, vetted independent cleaners register the trades and postcodes they cover,
jobs are broadcast to everyone who covers that trade in that postcode, and the
first cleaner to accept keeps the job.

### The service dimension
A trade is a first-class dimension, not a label, because it decides who a job is
offered to. Three tables carry it:

| Table | Holds |
| --- | --- |
| `services` | The trades on offer — each with its own minimum charge and optional add-on |
| `price_items` | Every bookable line, belonging to exactly one service |
| `cleaner_services` | Which trades each cleaner is approved for |

A cleaner with no rows in `cleaner_services` is offered nothing, which is the
safe default.

### One basket, one job per trade
A customer builds a single basket across services. `bookings` holds the customer
and address once; `jobs` holds **one visit per service**, each with its own slot,
cleaner, commission and reference (`FFL-ABC123-1`, `-2`, …).

The split is deliberate: a window cleaner and a carpet cleaner are two different
people arriving on two different days. A single job requiring one cleaner to
cover every trade in the basket would be unfillable.

Consequences worth knowing:
- The customer picks **a slot per service**, and `/api/marketplace/slots` answers
  availability for every requested trade in one request.
- Coverage is judged per trade. Windows being covered in CH41 says nothing about
  whether anyone there does ovens, so one booking can mix confirmed and
  provisional visits.
- The manage-my-booking link is one URL for the whole booking; each visit is
  rescheduled or cancelled on its own, and cancelling one leaves the rest alone.

### Money model
The cleaner collects the full job price from the customer on the day, per visit.
The platform invoices commission to the cleaner separately. No card payments run
through the marketplace.

### Routes
| Route | Who | Purpose |
| --- | --- | --- |
| `/book` | Customer | Postcode → services → basket → slot per service → confirm |
| `/book/confirmed/[ref]` | Customer | Booking receipt, one card per visit |
| `/booking/[ref]?t=…` | Customer | Manage a booking — reschedule or cancel any visit, no account needed |
| `/pro` | Cleaner | Pitch + sign in |
| `/pro/register` | Cleaner | Apply, with vetting details, trades, coverage and availability |
| `/pro/dashboard` | Cleaner | Live offers, accept/pass, diary, mark complete |
| `/pro/coverage` | Cleaner | Trades, postcode areas, working week, days off |
| `/pro/invoices` | Cleaner | Commission accrued and invoiced |
| `/admin` | Admin | Overview + notification log + recruitment demand by trade |
| `/admin/prices` | Admin | Services, per-service minimums and add-ons, price list, commission |
| `/admin/cleaners` | Admin | Vetting — approve / suspend / reject, edit trades and coverage |
| `/admin/jobs` | Admin | All jobs, filterable by trade, cancel, re-broadcast unfilled |
| `/admin/invoices` | Admin | Raise and settle commission invoices |

### Code layout
```
src/lib/marketplace/
├── db.ts        # Neon in production, PGlite locally; one Postgres dialect either way
├── schema.ts    # Idempotent DDL + seeded services and national price list
├── repo.ts      # All queries: matching, broadcast, allocation, invoicing, notifications
├── pricing.ts   # Instant-price engine, split by service — shared by server and browser
├── auth.ts      # scrypt passwords, HMAC-signed session cookies, admin gate
├── postcode.ts  # UK postcode parsing; coverage matches on the outward code
├── money.ts     # Integer pence in, formatted GBP out
└── types.ts
```

### Rules worth knowing
- **All money is integer pence.** Never floats.
- **Prices are recomputed server-side at booking.** The browser figure is display only.
- **Minimums are per service.** £90 is a sensible floor for sending a carpet
  machine out and an absurd one for a terraced window clean.
- **Add-ons are per service.** `services.protection_pct` above zero means that
  trade offers one (stain guard on carpets); zero means it doesn't.
- **Matching filters on trade as well as postcode**, in `findMatchingCleaners`,
  `getOpenSlots`, `hasCoverage` and `activateProvisionalJobs`. Admin hand-assignment
  is checked too, in the UI *and* in `assignJob`.
- **Allocation race is settled by one conditional UPDATE** in `acceptJob` — a second
  cleaner's accept updates zero rows and is told the job has gone.
- **Commission rate is snapshotted onto each job** at booking, so changing the national
  rate never rewrites historical jobs.
- **A completed job can only be billed once** — enforced by a unique index on
  `commission_invoice_lines.job_id`, so re-running invoicing is safe.
- **Customer address and phone are withheld** from broadcast offers until a cleaner
  accepts (`OFFER_COLUMNS` in `repo.ts` never selects them).
- Only slots with a genuinely free covering cleaner *in that trade* are offered.

### Environment variables
| Variable | Needed | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Production (required) | Neon Postgres connection string. Without it, local dev falls back to PGlite in `.data/`. |
| `MARKETPLACE_SECRET` | Production (required) | Long random string; signs session and booking-link tokens. |
| `ADMIN_PASSWORD` | Production (required) | Gates `/admin`. Dev falls back to `admin`. |
| `MARKETPLACE_BASE_URL` | Recommended | Public origin used to build the link inside job-offer texts. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | Strongly recommended | Delivers job-offer texts. All three must be set. |
| `RESEND_API_KEY` | Optional | Delivers notification emails. |
| `MARKETPLACE_FROM_EMAIL` | Optional | From address, required alongside `RESEND_API_KEY`. |

With no provider configured a message is still written to the `notifications`
table and shown in the admin log as "logged only", so nothing is silently lost —
but the cleaner never hears about it.

### Notifications
Job offers go to the email address and mobile number the cleaner gave at
registration, over both channels, subject to the per-cleaner `notify_sms` /
`notify_email` flags they control at `/pro/coverage`.

Every cleaner-facing message **leads with the trade**. Someone signed up for two
of them has to know which one a text is about before deciding whether to drop
what they're doing, and in a lock-screen preview only the first few words
survive.

SMS is the channel that matters: allocation is first-to-accept, so delivery speed
decides who gets the work. Numbers are normalised to E.164 by `phone.ts`; a
non-mobile number is skipped rather than failed.

The cleaner dashboard self-refreshes every 30 seconds while the tab is visible
(`AutoRefresh.tsx`), so an open dashboard never shows a stale offer list.

### Customer self-service
Customers manage their booking through a signed link, not an account — they book
once, so a password would be friction for no security gain.

- The token is an HMAC over the **booking** reference with a `booking:` purpose
  prefix (`bookingToken` in `auth.ts`), scoped to exactly one booking.
- A missing, wrong, or unknown reference all return an identical 404 — the page
  never reveals whether a reference exists.
- Server actions re-verify the token on every post, then look the job up *inside*
  that booking. Trusting the posted job reference on its own would let a valid
  link move somebody else's visit.

**Reschedule** keeps the assigned cleaner whenever they're free at the new slot;
otherwise the job is released, removed from their diary, and re-broadcast. Both
the old and new cleaner are told which happened. `rescheduled_count` tracks moves.

**Cancellation** is always allowed and applies to one visit at a time. Anything
inside `settings.cancellation_notice_hours` (admin-set, default 24) is flagged
`late_cancellation` and the cleaner's message says so.

Hours-until-slot is computed in Postgres as `AT TIME ZONE 'Europe/London'`, so
BST/GMT is handled correctly rather than drifting by an hour in summer.

### Local development
`npm run dev` creates `.data/marketplace` and runs an embedded Postgres (PGlite) —
no external database needed. Delete `.data/` to reset to a clean marketplace.
PGlite is loaded via `createRequire` in `db.ts` rather than a bundled import,
because Next's compiler otherwise resolves its browser build.

## Business details
- **Phone:** 0330 043 4811
- **Email:** info@freshforlesscleaningservices.co.uk
- **Registered entity:** `src/lib/company.ts` currently names Wirral Carpet
  Cleaning Limited as the company behind the trading name, carried over from the
  carpet site. Confirm this is the right entity for Cleaning Services before
  launch — it appears in the footer, the privacy policy and every commission
  invoice.
- Bank details for commission invoices live in `/admin/prices`, never in code:
  **the repository is public.**
