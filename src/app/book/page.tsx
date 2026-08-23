import SiteHeader from "@/components/marketplace/SiteHeader";
import Footer from "@/components/Footer";
import type { Metadata } from "next";
import BookingFlow from "@/components/marketplace/BookingFlow";
import BookingLanding from "@/components/marketplace/BookingLanding";
import {
  getBundles,
  getPriceItems,
  getServices,
  getSettings,
} from "@/lib/marketplace/repo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Book Cleaning Online — Instant Fixed Price, UK-Wide",
  description:
    "Instant fixed prices for carpets, ovens, general cleaning, gutters and windows anywhere in the UK. No home visit, no haggling, nothing to pay upfront — enter your postcode, pick your slots, and vetted local cleaners are confirmed.",
  alternates: { canonical: "/book" },
};

export default async function BookPage() {
  const [services, items, bundles, settings] = await Promise.all([
    getServices(true),
    getPriceItems(true),
    getBundles(true),
    getSettings(),
  ]);

  return (
    <>
      <SiteHeader />
      <main className="min-h-screen bg-slate-50">
      <header className="relative overflow-hidden bg-slate-900 pb-14 pt-14">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(59,153,245,0.18),transparent_55%)]"
        />
        <div className="relative mx-auto max-w-3xl px-4 text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent-400">
            Carpets · ovens · cleaning · gutters · windows
          </p>
          <h1 className="mt-3 text-4xl font-bold leading-tight text-white sm:text-5xl">
            Your fixed price in under a minute
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-slate-300">
            No home visit, no haggling, nothing to pay upfront. Enter your
            postcode, pick what needs doing, and we&apos;ll confirm a vetted
            local specialist for each job.
          </p>

          <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-slate-300">
            {[
              "4.9/5 from 2,000+ homes",
              "Insured & vetted cleaners",
              "100% satisfaction guarantee",
            ].map((point) => (
              <li key={point} className="flex items-center gap-2">
                <span className="text-accent-400">✓</span>
                {point}
              </li>
            ))}
          </ul>
        </div>
      </header>

      <div className="pt-10">
        <BookingFlow
          services={services}
          items={items}
          bundles={bundles}
          commissionPct={Number(settings.commission_pct)}
          landing={
            <BookingLanding
              services={services}
              items={items}
              bundles={bundles}
            />
          }
        />
      </div>

    </main>
      <Footer />
    </>
  );
}
