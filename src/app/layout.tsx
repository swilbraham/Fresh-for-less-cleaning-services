import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.freshforlesscleaningservices.co.uk"),
  title: "Fresh For Less Cleaning Services | Domestic, End of Tenancy & Commercial Cleaning",
  description:
    "Professional domestic, end of tenancy, deep and commercial cleaning services at prices that won't break the bank. Trusted by 2,000+ households and businesses across the UK.",
  keywords: [
    "cleaning services",
    "domestic cleaning",
    "end of tenancy cleaning",
    "deep cleaning",
    "spring cleaning",
    "after builders cleaning",
    "commercial cleaning",
    "office cleaning",
    "carpet cleaning",
    "oven cleaning",
    "window cleaning",
    "affordable cleaners near me",
  ],
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    locale: "en_GB",
    siteName: "Fresh For Less Cleaning Services",
    title: "Fresh For Less Cleaning Services | Professional Results, Affordable Prices",
    description:
      "Professional cleaning trusted by 2,000+ households & businesses. Free no-obligation quotes, vetted cleaners, 100% satisfaction guarantee.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Fresh For Less Cleaning Services",
    description:
      "Professional cleaning at affordable prices. Free quotes, vetted cleaners, 100% satisfaction guarantee. Call 0330 043 4811.",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  additionalType: "https://schema.org/ProfessionalService",
  name: "Fresh For Less Cleaning Services",
  description:
    "Professional domestic, end of tenancy, deep and commercial cleaning services delivering sparkling results at affordable prices.",
  telephone: "0330 043 4811",
  email: "info@freshforlesscleaningservices.co.uk",
  url: "https://www.freshforlesscleaningservices.co.uk",
  priceRange: "£",
  openingHoursSpecification: {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ],
    opens: "07:00",
    closes: "19:00",
  },
  aggregateRating: {
    "@type": "AggregateRating",
    ratingValue: "4.9",
    bestRating: "5",
    ratingCount: "2000",
  },
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Cleaning Services",
    itemListElement: [
      { "@type": "Offer", itemOffered: { "@type": "Service", name: "Domestic Cleaning" } },
      { "@type": "Offer", itemOffered: { "@type": "Service", name: "End of Tenancy Cleaning" } },
      { "@type": "Offer", itemOffered: { "@type": "Service", name: "Deep / Spring Cleaning" } },
      { "@type": "Offer", itemOffered: { "@type": "Service", name: "After Builders Cleaning" } },
      { "@type": "Offer", itemOffered: { "@type": "Service", name: "Commercial & Office Cleaning" } },
      { "@type": "Offer", itemOffered: { "@type": "Service", name: "Carpet & Upholstery Cleaning" } },
      { "@type": "Offer", itemOffered: { "@type": "Service", name: "Oven Cleaning" } },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-GB" className={inter.variable}>
      <body className="font-sans">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
