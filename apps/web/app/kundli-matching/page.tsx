import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { Sparkles, Star, ShieldCheck, Heart, Compass, CheckCircle2, ArrowRight } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Free Kundali Matching Online (36 Guna Milan) & Horoscope Check | LifePartner AI',
  description:
    'Get 100% free online Kundali matching (Ashtakoot 36 Guna Milan), Manglik Dosha evaluation, Nadi/Bhakoot compatibility, and AI values matching before connecting—with zero paywalls.',
  keywords: [
    'free kundali matching online',
    '36 guna milan free',
    'kundli matching for marriage',
    'free horoscope matching matrimony',
    'ashtakoot guna milan calculator',
    'manglik dosha check free',
    'bhakoot dosha matching',
    'nadi dosha compatibility',
    'vedic matrimony matching free',
  ],
  alternates: {
    canonical: 'https://www.lifepartnerai.in/kundli-matching',
  },
  openGraph: {
    title: 'Free 36-Guna Kundali Matching Online for Marriage | LifePartner AI',
    description:
      'Combine accurate Ashtakoot 36-Guna Vedic Kundali Milan and Manglik Dosha analysis with AI lifestyle compatibility inside our privacy-first free matrimony app.',
    url: 'https://www.lifepartnerai.in/kundli-matching',
    siteName: 'LifePartner AI',
    locale: 'en_IN',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Free Kundali Matching (36 Guna Milan) | LifePartner AI',
    description:
      'Instant 36-Guna Ashtakoot Kundali score + AI compatibility check at zero cost.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const ASHTAKOOT_KOOTAS = [
  { name: 'Varna (1 Point)', desc: 'Compares spiritual alignment, ego harmony, and shared work temperament.' },
  { name: 'Vashya (2 Points)', desc: 'Evaluates mutual attraction, influence, and willingness to adapt together.' },
  { name: 'Tara (3 Points)', desc: 'Assesses birth-star balance for health, fortune, and long-term wellbeing.' },
  { name: 'Yoni (4 Points)', desc: 'Measures physical, emotional, and intimate compatibility.' },
  { name: 'Graha Maitri (5 Points)', desc: 'Examines planetary friendship, mental wavelength, and communication ease.' },
  { name: 'Gana (6 Points)', desc: 'Matches core nature (Deva, Manushya, Rakshasa) to reduce daily friction.' },
  { name: 'Bhakoot (7 Points)', desc: 'Checks moon-sign house distance (including 1/7 Samasaptak harmony & family wealth).' },
  { name: 'Nadi (8 Points)', desc: 'Traditional health, genetics, and progeny compatibility factor.' },
];

const FAQS = [
  {
    question: 'Is Kundali matching really free on LifePartner AI?',
    answer:
      'Yes. Unlike paid matrimony websites that charge extra for horoscope unlocks, LifePartner AI includes 36-Guna Ashtakoot Kundali scores and Manglik checks directly inside verified match profiles for free.',
  },
  {
    question: 'What is considered a good Guna Milan score out of 36?',
    answer:
      'Traditionally, 18 to 24 points out of 36 is considered acceptable, 25 to 32 points indicates strong alignment, and 33+ is rare high compatibility. We show exact breakdowns so families can review Bhakoot, Nadi, and Graha Maitri transparently.',
  },
  {
    question: 'Does LifePartner AI combine Kundali Milan with modern lifestyle compatibility?',
    answer:
      'Yes. Astrology alone never replaces real values. LifePartner AI pairs optional Vedic compatibility with AI matching across career ambitions, city/NRI preferences, communication tone, and family habits.',
  },
  {
    question: 'Can parents review the Kundali compatibility score without exposing chats?',
    answer:
      'Yes. Candidates can share a clean Family Biodata link displaying verified profile details and horoscope highlights while keeping private conversations completely confidential.',
  },
];

export default function KundliMatchingPage() {
  return (
    <SeoGuideShell
      slug="kundli-matching"
      breadcrumbLabel="Free Kundali Matching"
      eyebrow="Vedic Astrology + AI Compatibility • ₹0 Free"
      headline="Free Online Kundali Matching"
      headlineAccent="36-Guna Ashtakoot Milan & Values Alignment"
      summary="Compare Ashtakoot 36-Guna Vedic horoscope scores, Nakshatra alignment, Rashi harmony, and Manglik checks alongside practical lifestyle compatibility—completely free inside LifePartner AI."
      schemaType="Service"
      schemaName="Free 36-Guna Kundali Matching Online"
      schemaDescription="Free online Ashtakoot 36-Guna Kundali Milan, Manglik Dosha analysis, and AI values compatibility matching for serious matrimony."
      areaServed={['India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Singapore']}
      faqs={FAQS}
      relatedLinks={[
        {
          title: '#1 Free Matrimony App',
          description: 'See how free mutual-match chat and blurred-photo privacy work without paywalls.',
          href: '/free-matrimony',
          badge: 'Free Matrimony',
        },
        {
          title: 'AI Compatibility Matching',
          description: 'Understand the 5 relationship dimensions paired with Guna Milan.',
          href: '/ai-compatibility-matching',
          badge: 'Science',
        },
        {
          title: 'India Matrimony Directory',
          description: 'Explore verified Indian brides and grooms across 40+ cities & 30+ communities.',
          href: '/matrimony',
          badge: 'Directory',
        },
      ]}
    >
      <section className="rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-2">
          <Star size={14} className="fill-current" />
          <span>8 Ashtakoot Parameters</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-2">
          How 36-Guna Ashtakoot Milan Works
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
          Our astrology engine computes all 8 traditional Vedic Kootas accurately, giving transparent point breakdowns for serious families.
        </p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {ASHTAKOOT_KOOTAS.map((koota) => (
            <div key={koota.name} className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/50">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white mb-1">{koota.name}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{koota.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid md:grid-cols-3 gap-5">
        <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm">
          <Compass className="text-indigo-600 dark:text-indigo-400 mb-3" size={24} />
          <h2 className="font-extrabold text-lg text-slate-900 dark:text-white mb-2">Manglik &amp; Gothra Support</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Filter preferences responsibly by Manglik status and Gothra while verifying practical day-to-day compatibility before families meet.
          </p>
        </div>
        <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm">
          <Sparkles className="text-purple-600 dark:text-purple-400 mb-3" size={24} />
          <h2 className="font-extrabold text-lg text-slate-900 dark:text-white mb-2">AI + Vedic Synergy</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Every horoscope preview sits alongside career, education, relocation, and communication scores so decisions feel grounded—not rushed.
          </p>
        </div>
        <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm">
          <ShieldCheck className="text-emerald-600 dark:text-emerald-400 mb-3" size={24} />
          <h2 className="font-extrabold text-lg text-slate-900 dark:text-white mb-2">Zero Paywalls or Spam</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            View Kundali scores and chat freely with mutual matches without paying unlock packs or exposing your birth chart publicly.
          </p>
        </div>
      </section>
    </SeoGuideShell>
  );
}
