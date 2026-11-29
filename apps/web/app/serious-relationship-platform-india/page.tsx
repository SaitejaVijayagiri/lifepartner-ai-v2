import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { Building2, ShieldCheck, HeartHandshake, Lock, Sparkles, MapPin } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Serious Relationship Platform in India | LifePartner AI',
  description:
    'Built for Indian singles tired of casual swipe apps and aggressive broker portals. Meet verified marriage-minded professionals with privacy-first controls.',
  alternates: {
    canonical: 'https://www.lifepartnerai.in/serious-relationship-platform-india',
  },
  openGraph: {
    title: 'Serious Relationship Platform in India | LifePartner AI',
    description:
      'Long-term intentional matchmaking across Bengaluru, Hyderabad, Mumbai, Delhi NCR, Pune & Chennai—without broker spam or casual swipe fatigue.',
    url: 'https://www.lifepartnerai.in/serious-relationship-platform-india',
    siteName: 'LifePartner AI',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Serious Relationship Platform in India | LifePartner AI',
    description:
      'Intentional relationship & marriage platform for Indian professionals with blurred-photo privacy and zero broker calls.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const FAQS = [
  {
    question: 'Why do Indian professionals struggle between casual dating apps and traditional matrimony portals?',
    answer:
      'Casual dating apps optimize for short-term entertainment, leaving serious singles exhausted by unclear intent. Traditional matrimony portals jump straight to parent-managed salary checklists and telemarketer calls. LifePartner AI bridges that gap with self-directed, values-first introductions built for committed relationships and marriage.',
  },
  {
    question: 'Will my phone number be visible to paid subscribers or marriage brokers?',
    answer:
      'No. Phone numbers and personal emails remain masked across public previews, search, and even mutual chats. LifePartner AI does not sell user phone directories to call centers or third-party brokers.',
  },
  {
    question: 'Can Indian women keep photos private from colleagues and strangers?',
    answer:
      'Yes. Female profiles default to Blur-Until-Accept photo privacy during onboarding so colleagues or unvetted browsers only see clear photos after you choose to accept their connection.',
  },
  {
    question: 'Is this meant for live-in/casual dating or committed marriage-oriented relationships?',
    answer:
      'Profiles declare explicit intent (Serious Matrimony or Meaningful Dating) upfront so you only match with partners who share your commitment timeline—whether that means getting to know each other directly first or involving families early.',
  },
  {
    question: 'Does LifePartner AI support both self-managed profiles and optional Kundali checking?',
    answer:
      'Yes. Working singles in cities like Bengaluru, Hyderabad, Mumbai, and Pune manage their own conversations freely while optionally checking 36-Guna Ashtakoot Kundali scores or sharing a read-only Family Biodata Link (?family=1) when ready.',
  },
];

const METRO_CORRIDORS = [
  { city: 'Hyderabad', focus: 'HITEC City tech, pharma & cosmopolitan Telugu families', href: '/find-compatible-partner-hyderabad' },
  { city: 'Bengaluru', focus: 'Product engineers, startup founders & dual-career singles', href: '/matrimony/location/bangalore' },
  { city: 'Mumbai', focus: 'Finance, media, design & coastal metro professionals', href: '/matrimony/location/mumbai' },
  { city: 'Delhi NCR', focus: 'Corporate leaders, civil services & NCR families', href: '/matrimony/location/delhi' },
  { city: 'Pune', focus: 'IT parks, automotive R&D & university alumni', href: '/matrimony/location/pune' },
  { city: 'Chennai', focus: 'Engineering, healthcare & rooted cultural values', href: '/matrimony/location/chennai' },
];

export default function SeriousRelationshipPlatformIndiaPage() {
  return (
    <SeoGuideShell
      slug="serious-relationship-platform-india"
      breadcrumbLabel="Serious Relationship Platform India"
      eyebrow="Built for Committed Singles Across India"
      headline="A Serious Relationship Platform in India"
      headlineAccent="Without Casual Chaos or Broker Pressure"
      summary="Between hookup-heavy swipe apps and commercial biodata portals lies what modern Indian professionals actually want: calm, verified conversations between two self-aware adults looking for lasting commitment—with total control over privacy and pace."
      schemaType="Service"
      schemaName="LifePartner AI Serious Relationship Platform India"
      schemaDescription="Values-driven serious relationship and matrimony platform for Indian metro professionals with blurred-photo privacy, masked phone contacts, and zero broker calls."
      areaServed="India"
      faqs={FAQS}
      relatedLinks={[
        {
          title: 'Compatible Partner in Hyderabad',
          description: 'Explore verified matches and safe meetup culture in Hyderabad.',
          href: '/find-compatible-partner-hyderabad',
          badge: 'Hyderabad Focus',
        },
        {
          title: 'India Matrimony & Women-First Edition',
          description: 'Explore regional languages, Kundali Milan & Queen VIP details.',
          href: '/india',
          badge: 'Matrimony & Kundali',
        },
        {
          title: 'Find a Life Partner Online',
          description: 'Practical red-flag, video screening & family intro checklist.',
          href: '/find-a-life-partner-online',
          badge: 'Guide',
        },
        {
          title: 'AI Compatibility Matching',
          description: 'How values, conflict style, finances & family harmony align.',
          href: '/ai-compatibility-matching',
          badge: 'Science',
        },
        {
          title: 'International Matrimony Platform',
          description: 'Connect seamlessly between Indian cities and NRI hubs globally.',
          href: '/international-matrimony-platform',
          badge: 'NRI Connect',
        },
        {
          title: 'AI Matchmaking Platform',
          description: 'Why structured dealbreaker + vector matching beats ELO swiping.',
          href: '/ai-matchmaking-platform',
          badge: 'Technology',
        },
      ]}
    >
      {/* Solving the Middle Gap in India */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white dark:bg-gray-900 rounded-3xl border border-slate-200 dark:border-gray-800 p-7 sm:p-10 shadow-sm space-y-6">
          <div className="max-w-3xl">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Closing the Gap Between Swipe Apps &amp; Traditional Marriage Portals
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Working women and men aged 24–36 across Indian metros often outgrow casual dating apps yet feel uncomfortable handing their personal phone numbers to conventional matrimony call centers. A serious relationship platform lets you build genuine rapport directly first—before bringing families together.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5 pt-2">
            {[
              {
                icon: <HeartHandshake size={20} />,
                title: 'Intentional Pacing',
                body: 'Declare whether you are ready for serious marriage within months or want thoughtful courtship first—so neither person wastes time with mismatched goals.',
              },
              {
                icon: <Lock size={20} />,
                title: 'Zero Coworker Awkwardness',
                body: 'Women control photo visibility with Blur-Until-Accept locks and keep full contact details private even inside mutual chats.',
              },
              {
                icon: <ShieldCheck size={20} />,
                title: 'Calm, Spam-Free Inbox',
                body: 'Photo-less unverified accounts are capped on cold messages, harassment phrases are blocked before delivery, and zero telemarketers call your phone.',
              },
            ].map((pillar) => (
              <div key={pillar.title} className="p-5 rounded-2xl bg-slate-50 dark:bg-gray-800/70 border border-slate-200/80 dark:border-gray-700/70 space-y-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  {pillar.icon}
                </div>
                <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">{pillar.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{pillar.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Major Indian Metro Communities */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-1">
              <Building2 size={14} />
              <span>Indian City Matchmaking</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Active Indian Metro Corridors
            </h2>
          </div>
          <Link href="/india" className="text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
            Explore full India Matrimony &amp; Kundali Hub →
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {METRO_CORRIDORS.map((m) => (
            <Link
              key={m.city}
              href={m.href}
              className="p-5 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 hover:border-rose-400 transition-all group flex items-start gap-3.5"
            >
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <MapPin size={18} />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white group-hover:text-rose-600 transition-colors">
                  {m.city} →
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{m.focus}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Dual Modern & Cultural Support */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="p-7 rounded-3xl bg-gradient-to-br from-indigo-50 via-purple-50 to-pink-50 dark:from-indigo-950/30 dark:via-purple-950/20 dark:to-pink-950/20 border border-indigo-200/80 dark:border-indigo-900/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-pink-700 dark:text-pink-300">
              <Sparkles size={14} />
              <span>Optional Family &amp; Kundali Harmony</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Direct First, Family-Ready Whenever You Decide
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Compare compatibility privately first, run optional 36-Guna Ashtakoot Kundali insights when important to your family, and send a clean read-only Family Biodata link only when you want parents involved.
            </p>
          </div>
          <Link
            href="/register?new=true&gender=Female&intent=matrimony&utm_source=seo&utm_medium=serious-relationship-platform-india"
            className="shrink-0 px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition-colors shadow-md"
          >
            Join as Indian Member →
          </Link>
        </div>
      </section>
    </SeoGuideShell>
  );
}
