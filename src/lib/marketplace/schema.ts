/**
 * Marketplace schema. Every statement is idempotent so `ensureSchema()` can run
 * on any cold start without a separate migration step.
 *
 * All money is stored as integer pence — never floats.
 *
 * This marketplace is multi-service: carpets, ovens, general cleaning, gutters
 * and windows. A trade is a first-class dimension rather than a label, because
 * it decides who a job is offered to — an oven specialist must never be texted
 * about a gutter clean. Three tables carry it:
 *
 *   services         the trades on offer, priced and minimum-charged separately
 *   price_items      every bookable line belongs to exactly one service
 *   cleaner_services which trades each cleaner has been approved for
 *
 * A customer builds one basket across services. `bookings` holds the customer
 * and address once; `jobs` holds one visit per service, each with its own slot,
 * its own cleaner and its own commission. That split is deliberate — a window
 * cleaner and a carpet cleaner are two different people arriving on two
 * different days, and pretending otherwise would leave jobs unfillable.
 */

/**
 * Bump whenever STATEMENTS or SEED change. Lets a cold start skip the whole
 * migration with a single query instead of replaying every statement.
 */
export const SCHEMA_VERSION = 1;

export const STATEMENTS: string[] = [
  // ---- Platform settings (single row) -------------------------------------
  `CREATE TABLE IF NOT EXISTS settings (
     id                        int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
     commission_pct            numeric(5,2) NOT NULL DEFAULT 20.00,
     min_notice_days           int  NOT NULL DEFAULT 1,
     booking_email             text NOT NULL DEFAULT 'info@freshforlesscleaningservices.co.uk',
     cancellation_notice_hours int  NOT NULL DEFAULT 24,
     payee_name                text NOT NULL DEFAULT '',
     payee_account             text NOT NULL DEFAULT '',
     payee_sort_code           text NOT NULL DEFAULT '',
     payee_address             text NOT NULL DEFAULT '',
     payment_terms_days        int  NOT NULL DEFAULT 7,
     legal_footer              text NOT NULL DEFAULT '',
     admin_mobile              text NOT NULL DEFAULT '',
     admin_sms_enabled         boolean NOT NULL DEFAULT true,
     updated_at                timestamptz NOT NULL DEFAULT now()
   )`,

  // ---- Services (the trades on offer) -------------------------------------
  // Minimum charge is per service because the trades are nothing alike: £90
  // is a sensible floor for sending a carpet machine out and an absurd one for
  // a terraced window clean. `protection_pct` above zero means the service
  // offers a protection add-on (stain guard on carpets); zero means it doesn't.
  `CREATE TABLE IF NOT EXISTS services (
     code                 text PRIMARY KEY,
     label                text NOT NULL,
     hint                 text NOT NULL DEFAULT '',
     blurb                text NOT NULL DEFAULT '',
     minimum_charge_pence int  NOT NULL DEFAULT 0,
     protection_pct       numeric(5,2) NOT NULL DEFAULT 0,
     protection_label     text NOT NULL DEFAULT '',
     protection_hint      text NOT NULL DEFAULT '',
     sort                 int  NOT NULL DEFAULT 100,
     active               boolean NOT NULL DEFAULT true
   )`,

  // ---- National price list (admin controlled) -----------------------------
  // `kind` groups items *within* a service on the booking form (carpets vs
  // upholstery); `service_code` decides which cleaner ever sees them.
  `CREATE TABLE IF NOT EXISTS price_items (
     code             text PRIMARY KEY,
     service_code     text NOT NULL REFERENCES services(code) ON DELETE CASCADE,
     label            text NOT NULL,
     hint             text NOT NULL DEFAULT '',
     kind             text NOT NULL DEFAULT '',
     unit_price_pence int  NOT NULL,
     max_qty          int  NOT NULL DEFAULT 10,
     sort             int  NOT NULL DEFAULT 100,
     active           boolean NOT NULL DEFAULT true
   )`,
  `CREATE INDEX IF NOT EXISTS price_items_service ON price_items (service_code)`,

  // Fixed-price bundles, e.g. "3 rooms for £99". Applied automatically when the
  // customer's quantity reaches the bundle size and it beats the itemised price.
  `CREATE TABLE IF NOT EXISTS price_bundles (
     id          serial PRIMARY KEY,
     item_code   text NOT NULL REFERENCES price_items(code) ON DELETE CASCADE,
     qty         int  NOT NULL,
     price_pence int  NOT NULL,
     label       text NOT NULL,
     active      boolean NOT NULL DEFAULT true
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS price_bundles_item_qty
     ON price_bundles (item_code, qty)`,

  // ---- Cleaners -----------------------------------------------------------
  `CREATE TABLE IF NOT EXISTS cleaners (
     id                 serial PRIMARY KEY,
     name               text NOT NULL,
     business_name      text NOT NULL DEFAULT '',
     email              text NOT NULL,
     phone              text NOT NULL,
     password_hash      text NOT NULL,
     status             text NOT NULL DEFAULT 'pending',
     insurance_provider text NOT NULL DEFAULT '',
     insurance_expiry   date,
     years_experience   int  NOT NULL DEFAULT 0,
     equipment          text NOT NULL DEFAULT '',
     dbs_checked        boolean NOT NULL DEFAULT false,
     admin_notes        text NOT NULL DEFAULT '',
     notify_sms         boolean NOT NULL DEFAULT true,
     notify_email       boolean NOT NULL DEFAULT true,
     created_at         timestamptz NOT NULL DEFAULT now(),
     reviewed_at        timestamptz
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS cleaners_email_lower
     ON cleaners (lower(email))`,

  // Which trades this cleaner is approved to be offered work in. A cleaner with
  // no rows here is offered nothing, which is the safe default.
  `CREATE TABLE IF NOT EXISTS cleaner_services (
     cleaner_id   int  NOT NULL REFERENCES cleaners(id) ON DELETE CASCADE,
     service_code text NOT NULL REFERENCES services(code) ON DELETE CASCADE,
     PRIMARY KEY (cleaner_id, service_code)
   )`,
  `CREATE INDEX IF NOT EXISTS cleaner_services_service
     ON cleaner_services (service_code)`,

  // Postcode coverage, stored as outward codes (the part before the space).
  `CREATE TABLE IF NOT EXISTS cleaner_areas (
     cleaner_id int  NOT NULL REFERENCES cleaners(id) ON DELETE CASCADE,
     outward    text NOT NULL,
     PRIMARY KEY (cleaner_id, outward)
   )`,
  `CREATE INDEX IF NOT EXISTS cleaner_areas_outward ON cleaner_areas (outward)`,

  // Weekly availability: one row per weekday the cleaner works (0 = Sunday).
  `CREATE TABLE IF NOT EXISTS cleaner_availability (
     cleaner_id int NOT NULL REFERENCES cleaners(id) ON DELETE CASCADE,
     weekday    int NOT NULL CHECK (weekday BETWEEN 0 AND 6),
     am         boolean NOT NULL DEFAULT true,
     pm         boolean NOT NULL DEFAULT true,
     PRIMARY KEY (cleaner_id, weekday)
   )`,

  // One-off days off, by half day. Cleaners have their own work outside the
  // platform, and blocking a whole day to cover one private afternoon costs
  // them the morning too.
  `CREATE TABLE IF NOT EXISTS cleaner_blackouts (
     cleaner_id int  NOT NULL REFERENCES cleaners(id) ON DELETE CASCADE,
     day        date NOT NULL,
     am         boolean NOT NULL DEFAULT true,
     pm         boolean NOT NULL DEFAULT true,
     PRIMARY KEY (cleaner_id, day)
   )`,

  // ---- Bookings -----------------------------------------------------------
  // One basket the customer submitted. Customer and address live here so a
  // five-service booking stores them once, and the manage-my-booking link is a
  // single URL rather than one per trade.
  `CREATE TABLE IF NOT EXISTS bookings (
     id             serial PRIMARY KEY,
     ref            text NOT NULL UNIQUE,
     customer_name  text NOT NULL,
     customer_email text NOT NULL,
     customer_phone text NOT NULL,
     address_line   text NOT NULL,
     town           text NOT NULL DEFAULT '',
     postcode       text NOT NULL,
     outward        text NOT NULL,
     notes          text NOT NULL DEFAULT '',
     total_pence    int  NOT NULL DEFAULT 0,
     created_at     timestamptz NOT NULL DEFAULT now()
   )`,

  // ---- Jobs (one visit, one trade, one cleaner) ---------------------------
  // The customer columns are duplicated from `bookings` rather than joined:
  // a job is what a cleaner accepts and gets paid for, and it has to stay
  // readable on its own in the cleaner's diary and on an invoice line.
  `CREATE TABLE IF NOT EXISTS jobs (
     id               serial PRIMARY KEY,
     ref              text NOT NULL UNIQUE,
     booking_id       int  REFERENCES bookings(id) ON DELETE CASCADE,
     service_code     text NOT NULL REFERENCES services(code),
     customer_name    text NOT NULL,
     customer_email   text NOT NULL,
     customer_phone   text NOT NULL,
     address_line     text NOT NULL,
     town             text NOT NULL DEFAULT '',
     postcode         text NOT NULL,
     outward          text NOT NULL,
     slot_date        date NOT NULL,
     slot_window      text NOT NULL,
     items            jsonb NOT NULL DEFAULT '[]'::jsonb,
     notes            text NOT NULL DEFAULT '',
     subtotal_pence   int NOT NULL,
     total_pence      int NOT NULL,
     commission_pct   numeric(5,2) NOT NULL,
     commission_pence int NOT NULL,
     status           text NOT NULL DEFAULT 'offered',
     cleaner_id       int REFERENCES cleaners(id) ON DELETE SET NULL,
     created_at       timestamptz NOT NULL DEFAULT now(),
     accepted_at      timestamptz,
     completed_at     timestamptz,
     cancelled_at     timestamptz,
     cancel_reason    text NOT NULL DEFAULT '',
     cancelled_by     text NOT NULL DEFAULT '',
     late_cancellation boolean NOT NULL DEFAULT false,
     rescheduled_count int NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS jobs_status ON jobs (status)`,
  `CREATE INDEX IF NOT EXISTS jobs_cleaner ON jobs (cleaner_id)`,
  `CREATE INDEX IF NOT EXISTS jobs_outward ON jobs (outward)`,
  `CREATE INDEX IF NOT EXISTS jobs_service ON jobs (service_code)`,
  `CREATE INDEX IF NOT EXISTS jobs_booking ON jobs (booking_id)`,

  // Broadcast record: one row per cleaner the job was offered to.
  `CREATE TABLE IF NOT EXISTS job_offers (
     id           serial PRIMARY KEY,
     job_id       int NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
     cleaner_id   int NOT NULL REFERENCES cleaners(id) ON DELETE CASCADE,
     sent_at      timestamptz NOT NULL DEFAULT now(),
     response     text,
     responded_at timestamptz
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS job_offers_job_cleaner
     ON job_offers (job_id, cleaner_id)`,

  // A cleaner walking away from an accepted job is the thing most likely to
  // cost a customer, so it gets its own record. Notice given is stored at the
  // moment of the drop because it can't be reconstructed afterwards.
  `CREATE TABLE IF NOT EXISTS job_drops (
     id           serial PRIMARY KEY,
     job_id       int NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
     cleaner_id   int NOT NULL REFERENCES cleaners(id) ON DELETE CASCADE,
     dropped_by   text NOT NULL DEFAULT 'cleaner',
     hours_notice numeric(8,2) NOT NULL DEFAULT 0,
     reason       text NOT NULL DEFAULT '',
     dropped_at   timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS job_drops_cleaner ON job_drops (cleaner_id)`,

  // ---- Commission invoicing ----------------------------------------------
  `CREATE TABLE IF NOT EXISTS commission_invoices (
     id           serial PRIMARY KEY,
     ref          text NOT NULL UNIQUE,
     cleaner_id   int  NOT NULL REFERENCES cleaners(id) ON DELETE CASCADE,
     period_start date NOT NULL,
     period_end   date NOT NULL,
     total_pence  int  NOT NULL,
     status       text NOT NULL DEFAULT 'issued',
     issued_at    timestamptz NOT NULL DEFAULT now(),
     paid_at      timestamptz
   )`,
  `CREATE TABLE IF NOT EXISTS commission_invoice_lines (
     invoice_id   int NOT NULL REFERENCES commission_invoices(id) ON DELETE CASCADE,
     job_id       int NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
     amount_pence int NOT NULL,
     PRIMARY KEY (invoice_id, job_id)
   )`,
  // A completed job can only ever appear on one commission invoice.
  `CREATE UNIQUE INDEX IF NOT EXISTS commission_invoice_lines_job
     ON commission_invoice_lines (job_id)`,

  // ---- Demand in uncovered areas ------------------------------------------
  // A postcode with no cleaner is a lost customer AND the best possible signal
  // of where to recruit next, so capture it rather than showing a dead end.
  // The service is recorded too: "nobody does gutters in CH43" is a different
  // recruitment problem from "nobody works in CH43 at all".
  `CREATE TABLE IF NOT EXISTS coverage_requests (
     id           serial PRIMARY KEY,
     name         text NOT NULL DEFAULT '',
     email        text NOT NULL,
     phone        text NOT NULL DEFAULT '',
     postcode     text NOT NULL,
     outward      text NOT NULL,
     service_code text NOT NULL DEFAULT '',
     created_at   timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS coverage_requests_outward
     ON coverage_requests (outward)`,

  // Every booking texts cleaners, so an open booking endpoint is a way to
  // spend someone else's money. Counters live in the database because
  // serverless instances don't share memory.
  `CREATE TABLE IF NOT EXISTS rate_limits (
     bucket       text NOT NULL,
     key          text NOT NULL,
     window_start timestamptz NOT NULL DEFAULT now(),
     count        int NOT NULL DEFAULT 0,
     PRIMARY KEY (bucket, key)
   )`,

  // ---- Notification outbox ------------------------------------------------
  // Written on every broadcast/allocation event. A sender picks these up; with
  // no provider configured they still give admin a full audit trail.
  `CREATE TABLE IF NOT EXISTS notifications (
     id         serial PRIMARY KEY,
     channel    text NOT NULL DEFAULT 'email',
     recipient  text NOT NULL,
     subject    text NOT NULL,
     body       text NOT NULL,
     job_id     int REFERENCES jobs(id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL DEFAULT now(),
     sent_at    timestamptz,
     error      text
   )`,

  // ==== ONE-OFF DATA CHANGES — always the last entries in this array ========
  // These get replaced wholesale on each version bump, so nothing else may
  // live below this line. Ongoing price changes belong in /admin/prices, not
  // here: a one-off replayed on a later bump silently undoes admin edits.
];

/** The five trades, in the order the booking form shows them. */
const SERVICES: [
  code: string,
  label: string,
  hint: string,
  blurb: string,
  minimumPence: number,
  protectionPct: number,
  protectionLabel: string,
  protectionHint: string,
  sort: number
][] = [
  [
    "carpet",
    "Carpet & upholstery cleaning",
    "Carpets, rugs, sofas and chairs",
    "Hot-water extraction that lifts out what a vacuum leaves behind. Rooms, stairs, rugs and fabric suites.",
    9000,
    20,
    "Stain guard",
    "Invisible protective layer — spills sit on top instead of soaking in",
    10,
  ],
  [
    "oven",
    "Oven cleaning",
    "Ovens, hobs, extractors and ranges",
    "Dip-tank cleaning that takes the door glass, racks and trays back to new. No caustic fumes left in the kitchen.",
    4500,
    0,
    "",
    "",
    20,
  ],
  [
    "domestic",
    "General cleaning",
    "Regular, deep and end of tenancy",
    "Vetted, insured cleaners for a weekly tidy, a one-off deep clean, or a full end-of-tenancy hand-back.",
    4500,
    0,
    "",
    "",
    30,
  ],
  [
    "gutter",
    "Gutter cleaning",
    "Gutters, downpipes, fascias and soffits",
    "Vacuum clearing from the ground with camera proof, so nothing goes up a ladder and nothing gets guessed at.",
    6000,
    0,
    "",
    "",
    40,
  ],
  [
    "window",
    "Window cleaning",
    "Windows, frames, conservatories and solar panels",
    "Pure-water pole cleaning up to three storeys — frames and sills done as standard, not as an extra.",
    1500,
    0,
    "",
    "",
    50,
  ],
];

/**
 * Default national price list — admin can change every figure from
 * /admin/prices. These are starting points chosen to sit mid-market for the
 * North West; they are data, not decisions, and are expected to be edited
 * before the first cleaner is recruited.
 */
const ITEMS: [
  code: string,
  service: string,
  label: string,
  hint: string,
  kind: string,
  pricePence: number,
  maxQty: number,
  sort: number
][] = [
  // ---- Carpet & upholstery ------------------------------------------------
  ["room", "carpet", "Carpeted room", "Bedroom, lounge, dining room", "Carpets", 4500, 12, 10],
  ["stairs", "carpet", "Staircase", "One flight, up to 14 steps", "Carpets", 4500, 3, 20],
  ["landing", "carpet", "Landing", "Upstairs landing area", "Carpets", 1500, 3, 30],
  ["hall", "carpet", "Hallway", "Entrance hall or corridor", "Carpets", 1500, 3, 40],
  ["rug", "carpet", "Rug (small)", "Up to 2m x 3m", "Carpets", 3000, 8, 50],
  ["rug_large", "carpet", "Rug (large)", "Over 2m x 3m", "Carpets", 5500, 6, 55],
  ["sofa2", "carpet", "2-seater sofa", "Fabric upholstery clean", "Upholstery", 6000, 4, 60],
  ["sofa3", "carpet", "3-seater sofa", "Fabric upholstery clean", "Upholstery", 9000, 4, 70],
  ["sofa_corner", "carpet", "Corner sofa (5 seats)", "L-shaped or corner suite", "Upholstery", 15000, 2, 72],
  ["sofa_corner_large", "carpet", "Corner sofa (6-7 seats)", "Larger L-shaped or corner suite", "Upholstery", 19500, 2, 74],
  ["armchair", "carpet", "Armchair", "Single fabric chair", "Upholstery", 3000, 8, 80],
  ["dining_chair", "carpet", "Dining chair", "Fabric seat pad or fully upholstered", "Upholstery", 1200, 12, 85],
  ["stain", "carpet", "Heavy stain treatment", "Per affected area", "Extras", 1500, 10, 100],
  ["pet", "carpet", "Pet odour treatment", "Per room treated", "Extras", 2000, 10, 110],

  // ---- Oven cleaning ------------------------------------------------------
  ["oven_single", "oven", "Single oven", "One cavity, door glass and racks", "Ovens", 7500, 4, 10],
  ["oven_double", "oven", "Double oven", "Two cavities, door glass and racks", "Ovens", 9500, 4, 20],
  ["oven_range_90", "oven", "Range cooker (90cm)", "Includes hob and racks", "Ovens", 12500, 2, 30],
  ["oven_range_100", "oven", "Range cooker (100cm+)", "Includes hob and racks", "Ovens", 14500, 2, 40],
  ["oven_aga", "oven", "AGA (2 oven)", "Enamel-safe clean, add £40 per extra oven", "Ovens", 16000, 2, 50],
  ["hob", "oven", "Hob", "Gas, ceramic or induction", "Kitchen", 2500, 3, 60],
  ["extractor", "oven", "Extractor hood", "Filters degreased", "Kitchen", 2500, 3, 70],
  ["microwave", "oven", "Microwave", "Inside and out", "Kitchen", 2000, 3, 80],
  ["warming_drawer", "oven", "Warming drawer", "Cleaned with the main oven", "Kitchen", 1500, 3, 85],
  ["bbq", "oven", "BBQ or outdoor grill", "Gas or charcoal, grates and burners", "Outdoor", 7000, 2, 90],

  // ---- General cleaning ---------------------------------------------------
  ["clean_hour", "domestic", "Regular clean (per hour)", "Weekly or fortnightly, minimum 2 hours", "By the hour", 2200, 12, 10],
  ["deep_hour", "domestic", "Deep / spring clean (per hour)", "Skirtings, insides of cupboards, the lot", "By the hour", 2800, 16, 20],
  ["ironing_hour", "domestic", "Ironing (per hour)", "Added to a cleaning visit", "By the hour", 2000, 6, 30],
  ["eot_1bed", "domestic", "End of tenancy — 1 bed", "Full hand-back clean, oven included", "End of tenancy", 18500, 2, 40],
  ["eot_2bed", "domestic", "End of tenancy — 2 bed", "Full hand-back clean, oven included", "End of tenancy", 22500, 2, 50],
  ["eot_3bed", "domestic", "End of tenancy — 3 bed", "Full hand-back clean, oven included", "End of tenancy", 27500, 2, 60],
  ["eot_4bed", "domestic", "End of tenancy — 4+ bed", "Full hand-back clean, oven included", "End of tenancy", 34000, 2, 70],
  ["fridge", "domestic", "Inside fridge / freezer", "Emptied, cleaned and deodorised", "Add-ons", 2500, 3, 80],
  ["cupboards", "domestic", "Inside kitchen cupboards", "All units, per kitchen", "Add-ons", 3500, 2, 90],
  ["balcony", "domestic", "Balcony or patio sweep", "Swept, washed down and tidied", "Add-ons", 2500, 3, 100],

  // ---- Gutter cleaning ----------------------------------------------------
  ["gutter_terrace", "gutter", "Gutter clearing — terraced", "Front and back, camera proof", "Gutters", 7000, 2, 10],
  ["gutter_semi", "gutter", "Gutter clearing — semi-detached", "All accessible runs, camera proof", "Gutters", 8500, 2, 20],
  ["gutter_detached", "gutter", "Gutter clearing — detached", "All accessible runs, camera proof", "Gutters", 11000, 2, 30],
  ["gutter_bungalow", "gutter", "Gutter clearing — bungalow", "All accessible runs, camera proof", "Gutters", 6500, 2, 40],
  ["downpipe", "gutter", "Downpipe unblock", "Per downpipe cleared", "Gutters", 3500, 6, 50],
  ["fascia_soffit", "gutter", "Fascia & soffit clean (per side)", "Washed down to the original colour", "Exterior", 4500, 4, 60],
  ["gutter_exterior", "gutter", "Gutter exterior wash (per side)", "Front face of the guttering", "Exterior", 3000, 4, 70],
  ["conservatory_roof", "gutter", "Conservatory roof clean", "Glass or polycarbonate, plus box gutter", "Exterior", 7500, 2, 80],

  // ---- Window cleaning ----------------------------------------------------
  ["win_flat", "window", "Window clean — flat / apartment", "Frames and sills included", "Windows", 1400, 2, 10],
  ["win_terrace", "window", "Window clean — terraced", "Frames and sills included", "Windows", 1500, 2, 20],
  ["win_bungalow", "window", "Window clean — bungalow", "Frames and sills included", "Windows", 1600, 2, 30],
  ["win_semi", "window", "Window clean — semi-detached", "Frames and sills included", "Windows", 2000, 2, 40],
  ["win_detached", "window", "Window clean — detached", "Frames and sills included", "Windows", 2800, 2, 50],
  ["win_conservatory", "window", "Conservatory (roof and glass)", "Roof, sides and frames", "Windows", 3000, 2, 60],
  ["win_internal", "window", "Interior windows (per room)", "Inside glass, frames and sills", "Extras", 600, 15, 70],
  ["win_frames_deep", "window", "Frames & sills deep clean", "One-off restorative clean, whole house", "Extras", 4500, 2, 80],
  ["win_solar", "window", "Solar panel clean (per panel)", "Pure water, no detergent residue", "Extras", 800, 24, 90],
];

/** Fixed-price bundles, applied whenever they beat the itemised price. */
const BUNDLES: [itemCode: string, qty: number, pricePence: number, label: string][] = [
  ["room", 3, 9900, "3 rooms for £99"],
  ["win_internal", 6, 3000, "6 rooms of interior glass for £30"],
  ["win_solar", 10, 6500, "10 solar panels for £65"],
];

export const SEED: [string, unknown[]][] = [
  ["INSERT INTO settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING", []],

  ...SERVICES.map(
    ([code, label, hint, blurb, minimum, protectionPct, protectionLabel, protectionHint, sort]) =>
      [
        `INSERT INTO services
           (code, label, hint, blurb, minimum_charge_pence,
            protection_pct, protection_label, protection_hint, sort)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (code) DO NOTHING`,
        [code, label, hint, blurb, minimum, protectionPct, protectionLabel, protectionHint, sort],
      ] as [string, unknown[]]
  ),

  ...ITEMS.map(
    ([code, service, label, hint, kind, price, maxQty, sort]) =>
      [
        `INSERT INTO price_items
           (code, service_code, label, hint, kind, unit_price_pence, max_qty, sort)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (code) DO NOTHING`,
        [code, service, label, hint, kind, price, maxQty, sort],
      ] as [string, unknown[]]
  ),

  ...BUNDLES.map(
    ([itemCode, qty, price, label]) =>
      [
        `INSERT INTO price_bundles (item_code, qty, price_pence, label)
         VALUES ($1,$2,$3,$4) ON CONFLICT (item_code, qty) DO NOTHING`,
        [itemCode, qty, price, label],
      ] as [string, unknown[]]
  ),
];
