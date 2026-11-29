import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { Globe2, Plane, FileText, Video, ShieldCheck, Users } from 'lucide-react';

export const metadata: Metadata = {
  title: 'International Matrimony Platform for NRIs & Global Singles | LifePartner AI',
  description:
    'Connect across USA, UK, Canada, Australia, UAE, Singapore & India without steep NRI bureau packages. Built-in visa clarity, masked video calls & family biodata links.',
  alternates: {
    canonical: 'https://www.lifepartnerai.in/international-matrimony-platform',
  },
  openGraph: {
    title: 'International Matrimony Platform for NRIs & Global Singles | LifePartner AI',
    description:
      'Cross-border matrimony for diaspora professionals and families: free mutual chat, in-app HD video dates across time zones, and privacy-first controls.',
    url: 'https://www.lifepartnerai.in/international-matrimony-platform',
    siteName: 'LifePartner AI',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'International Matrimony Platform | LifePartner AI',
    description:
      'Safe NRI & cross-border matchmaking across USA, UK, Canada, Australia, UAE, Singapore & India.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const FAQS = [
  {
    question: 'Why do traditional NRI matrimony portals charge $500+ while this platform stays accessible?',
    answer:
      'Legacy bureaus gate NRI directories behind expensive quarterly fees and broker-assisted tiers. LifePartner AI lets global and Indian singles register, browse, and chat with mutual matches for free—with complimentary Lifetime Queen VIP perks for women after a quick photo and selfie check—keeping only coin boosts and optional male upgrades.',
  },
  {
    question: 'How should NRI and cross-border matches evaluate relocation and visa stability early?',
    answer:
      'Discuss work authorization realities (such as H-1B/Green Card timelines in the US, Skilled Worker routes in the UK, Canada PR, or UAE residence) and long-term settlement intent within your first two video conversations to avoid surprises later.',
  },
  {
    question: 'Can parents in India review a match profile living in the US, UK, or Dubai safely?',
    answer:
      'Yes. Members can share a read-only Family Biodata Link (?family=1) highlighting education, career, lifestyle, and cultural details across time zones without exposing private conversations or direct mobile numbers.',
  },
  {
    question: 'How do cross-border couples stay safe when meeting from different time zones?',
    answer:
      'Start with encrypted in-app HD audio and video calls rather than giving personal WhatsApp numbers immediately, verify whether a match has completed selfie verification, and involve trusted friends or family before booking international travel.',
  },
  {
    question: 'Can professionals living in India match directly with NRIs abroad?',
    answer:
      'Yes. You can filter by country, city, mother tongue, education, or relocation openness—connecting candidates in India with verified Indian diaspora professionals across North America, Europe, the Middle East, and APAC.',
  },
];

const GLOBAL_CORRIDORS = [
  { label: '🇺🇸 United States (Bay Area, NYC, Seattle, Dallas)', href: '/usa' },
  { label: '🇬🇧 United Kingdom (London, Manchester, Midlands)', href: '/uk' },
  { label: '🇨🇦 Canada (Toronto, Vancouver, Calgary)', href: '/canada' },
  { label: '🇦🇺 Australia (Sydney, Melbourne, Brisbane)', href: '/australia' },
  { label: '🇦🇪 UAE & Gulf (Dubai, Abu Dhabi)', href: '/uae' },
  { label: '🇸🇬 Singapore & APAC', href: '/singapore' },
];

export default function InternationalMatrimonyPlatformPage() {
  return (
    <SeoGuideShell
      slug="international-matrimony-platform"
      breadcrumbLabel="International Matrimony Platform"
      eyebrow="Borderless Matchmaking & NRI Safety"
      headline="An International Matrimony Platform Built for"
      headlineAccent="Global Careers, Families & Cross-Border Trust"
      summary="Finding a compatible partner across time zones—whether you live in San Jose, London, Toronto, Dubai, Singapore, or Hyderabad—requires transparent relocation alignment, masked video calls, and zero broker paywalls."
      schemaType="Service"
      schemaName="LifePartner AI International Matrimony Platform"
      schemaDescription="Cross-border matrimony platform for NRIs and global singles featuring free mutual chat, in-app HD video dates, read-only family biodata links, and women-first photo privacy."
      areaServed={['United States', 'United Kingdom', 'Canada', 'Australia', 'United Arab Emirates', 'Singapore', 'India']}
      faqs={FAQS}
      relatedLinks={[
        {
          title: 'Compatible Partner in Hyderabad',
          description: 'Connect across Hyderabad tech & medical hubs and NRI families.',
          href: '/find-compatible-partner-hyderabad',
          badge: 'City Guide',
        },
        {
          title: 'Serious Relationship Platform in India',
          description: 'For metro singles balancing career growth and serious marriage goals.',
          href: '/serious-relationship-platform-india',
          badge: 'India Hub',
        },
        {
          title: 'AI Compatibility Matching',
          description: 'How values, financial goals & relocation openness align long term.',
          href: '/ai-compatibility-matching',
          badge: 'Compatibility',
        },
        {
          title: 'Find a Life Partner Online',
          description: 'Video screening & verification checkpoints across borders.',
          href: '/find-a-life-partner-online',
          badge: 'Playbook',
        },
        {
          title: 'Worldwide Matrimony Hub',
          description: 'Browse cities, professions, communities & intents globally.',
          href: '/matrimony',
          badge: 'Directory',
        },
        {
          title: 'AI Matchmaking Platform',
          description: 'Privacy-first engineering designed to eliminate broker spam.',
          href: '/ai-matchmaking-platform',
          badge: 'Platform',
        },
      ]}
    >
      {/* Cross-Border Challenges & Solutions */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Solving Real Cross-Border Matchmaking Friction
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Global singles face unique distance, immigration, and family coordination questions that ordinary dating apps ignore.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: <Plane size={20} />,
              title: 'Relocation & Visa Clarity',
              body: 'Surface country, city flexibility, and work authorization expectations early so two careers can realistically plan life in the same city.',
            },
            {
              icon: <Video size={20} />,
              title: 'Time-Zone In-App HD Video',
              body: 'Schedule private audio and video dates inside the app across London, New York, Sydney, and Bengaluru without swapping personal phone numbers upfront.',
            },
            {
              icon: <FileText size={20} />,
              title: 'Read-Only Family Biodatas',
              body: 'Share a clean summary link with parents in India or abroad showing education, family background, and values while keeping chats private.',
            },
            {
              icon: <ShieldCheck size={20} />,
              title: 'Anti-Scam & Selfie Verification',
              body: 'Prioritize selfie-reviewed international members while our automated shield catches financial solicitation and unverified cold-DM spam.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm space-y-3"
            >
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                {item.icon}
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">{item.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Regional NRI Corridors */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white dark:bg-gray-900 rounded-3xl border border-slate-200 dark:border-gray-800 p-7 sm:p-9 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-2">
            <Globe2 size={15} />
            <span>Global Diaspora &amp; International Hubs</span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white mb-3">
            Active International Matrimony Regions
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-6 max-w-2xl">
            Browse verified diaspora singles and professionals open to both local settlement and relocation across major global hubs.
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {GLOBAL_CORRIDORS.map((corridor) => (
              <Link
                key={corridor.href}
                href={corridor.href}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-gray-800/80 border border-slate-200 dark:border-gray-700 hover:border-indigo-400 text-sm font-bold text-slate-800 dark:text-slate-100 transition-colors flex items-center justify-between"
              >
                <span>{corridor.label}</span>
                <span className="text-indigo-600 dark:text-indigo-400 ml-2">→</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Cultural Balance Note */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="p-7 rounded-3xl bg-gradient-to-r from-pink-50 via-rose-50 to-indigo-50 dark:from-pink-950/30 dark:via-rose-950/20 dark:to-indigo-950/20 border border-pink-200 dark:border-pink-900/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-pink-700 dark:text-pink-300">
              <Users size={14} />
              <span>Respecting Women Globally</span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Zero NRI Bureau Upsells for Women Worldwide
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Women living anywhere in the world keep blurred-photo controls enabled until accepted and receive complimentary Queen VIP access upon adding a clear profile photo and selfie verification.
            </p>
          </div>
          <Link
            href="/register?new=true&gender=Female&intent=matrimony&utm_source=seo&utm_medium=international-matrimony-platform"
            className="shrink-0 px-6 py-3 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm transition-colors shadow-md"
          >
            Claim Women VIP Free →
          </Link>
        </div>
      </section>
    </SeoGuideShell>
  );
}
