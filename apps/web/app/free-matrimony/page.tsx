import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { MATRIMONY_COMPARISON_ROWS } from '@/lib/homeSeoData';
import { CheckCircle2, ShieldCheck, Crown, Lock, Globe2, MessageCircle, Sparkles, ArrowRight } from 'lucide-react';

export const metadata: Metadata = {
  title: '#1 Free Matrimony App in India & Worldwide (No Payment) | LifePartner AI',
  description:
    'Looking for a 100% free matrimony site without registration fees or pay-to-reply walls? LifePartner AI offers free registration, free mutual-match chat, free 36-Guna Kundali matching, blurred-photo privacy, zero telemarketer spam, and Lifetime Queen VIP for women.',
  keywords: [
    'free matrimony',
    '#1 free matrimony app',
    'free matrimony site india',
    'free matrimony without payment',
    '100% free matrimony chat',
    'best free matrimony website',
    'free indian matrimony app',
    'matrimony without broker calls',
    'shaadi alternative free',
    'jeevansathi alternative free',
    'bharat matrimony alternative free',
    'free nri matrimony usa uk canada australia',
    'telugu free matrimony',
    'tamil free matrimony',
    'hindi free matrimony',
    'kannada free matrimony',
  ],
  alternates: {
    canonical: 'https://www.lifepartnerai.in/free-matrimony',
  },
  openGraph: {
    title: '#1 Free Matrimony App Without Subscription Walls | LifePartner AI',
    description:
      'Discover why families and singles choose LifePartner AI as their #1 free matrimony alternative: zero pay-to-chat locks, zero telemarketer calls, blurred photos until accepted, and free Kundali Milan.',
    url: 'https://www.lifepartnerai.in/free-matrimony',
    siteName: 'LifePartner AI',
    locale: 'en_IN',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: '#1 Free Matrimony App India & NRI | LifePartner AI',
    description:
      'Free mutual-match chat, free 36-Guna Kundali matching, zero telemarketer spam, and Free Queen VIP for women.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const FAQS = [
  {
    question: 'Is LifePartner AI genuinely a 100% free matrimony app without hidden payment walls?',
    answer:
      'Yes. Account creation, AI compatibility search, Vedic Kundali Milan (36 Gunas), profile verification, and messaging between mutual matches are completely free—with no ₹5,000 forced subscription unlock fees just to reply.',
  },
  {
    question: 'Why do women get Lifetime Queen VIP free on LifePartner AI?',
    answer:
      'Safety and participation come first. Female members receive verified Lifetime Queen VIP benefits, photo-blur privacy controls until accepted, AI Anti-Creep & Anti-Scam filtering, and masked phone security at ₹0 cost.',
  },
  {
    question: 'Will my phone number be leaked to marriage brokers or telemarketers?',
    answer:
      'Never. Unlike legacy portals that trigger daily sales and renewal calls, your mobile number is never sold or publicly displayed. All chats, voice notes, and HD video calls stay safely masked inside the app.',
  },
  {
    question: 'Can Indian families review a biodata without seeing private chats?',
    answer:
      'Yes. You can generate a dedicated read-only Family Biodata Link showing education, profession, background, and compatibility highlights while keeping private chats and personal contact digits protected.',
  },
  {
    question: 'Which regional languages and NRI countries are covered?',
    answer:
      'You can find verified brides and grooms across Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali, Punjabi, and Gujarati communities in India plus NRI hubs in USA, UK, Canada, Australia, UAE, and Singapore.',
  },
];

const REGIONAL_HUBS = [
  { label: 'Telugu Free Matrimony', href: '/matrimony/intent/telugu-matrimony-free-chat' },
  { label: 'Tamil Free Matrimony', href: '/matrimony/intent/tamil-matrimony-free-chat' },
  { label: 'Hindi Free Matrimony', href: '/matrimony/intent/hindi-matrimony-free-chat' },
  { label: 'Kannada Free Matrimony', href: '/matrimony/intent/kannada-matrimony-free-chat' },
  { label: 'Kerala Malayalam Matrimony', href: '/matrimony/intent/kerala-matrimony-free-chat' },
  { label: 'Marathi Free Matrimony', href: '/matrimony/intent/marathi-matrimony-free-chat' },
  { label: 'Bengali Free Matrimony', href: '/matrimony/intent/bengali-matrimony-free-chat' },
  { label: 'Punjabi Free Matrimony', href: '/matrimony/intent/punjabi-matrimony-free-chat' },
  { label: 'Gujarati Free Matrimony', href: '/matrimony/intent/gujarati-matrimony-free-chat' },
  { label: 'Free NRI Matrimony Worldwide', href: '/matrimony/intent/nri-matrimony-chat' },
  { label: 'Second Marriage Free Matrimony', href: '/matrimony/intent/second-marriage-matrimony-free' },
  { label: 'Free Kundali Matching (36 Gunas)', href: '/kundli-matching' },
];

export default function FreeMatrimonyPage() {
  return (
    <SeoGuideShell
      slug="free-matrimony"
      breadcrumbLabel="Free Matrimony"
      eyebrow="#1 Free Matrimony • Zero Spam & Paywalls"
      headline="India & Global NRI's #1"
      headlineAccent="Free Matrimony App Without Payment Walls"
      summary="Legacy matrimony portals lock replies behind ₹5,000+ subscriptions and flood your phone with telemarketer sales calls. LifePartner AI gives you verified human profiles, blurred-photo privacy, free 36-Guna Kundali matching, and free mutual-match chat."
      schemaType="Service"
      schemaName="LifePartner AI #1 Free Matrimony Service"
      schemaDescription="Privacy-first 100% free matrimony platform connecting verified Indian and NRI brides and grooms with free mutual-match chat, 36-Guna Kundali Milan, and Women-First safety controls."
      areaServed={['India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'United Arab Emirates', 'Singapore']}
      faqs={FAQS}
      relatedLinks={[
        {
          title: 'Free 36-Guna Kundali Matching',
          description: 'Instant Ashtakoot Guna Milan, Manglik & AI values compatibility at ₹0.',
          href: '/kundli-matching',
          badge: 'Astrology',
        },
        {
          title: 'India Matrimony Hub',
          description: 'Explore city, state & regional communities across Delhi, Mumbai, Bengaluru & Hyderabad.',
          href: '/india',
          badge: 'India',
        },
        {
          title: 'For Women: Free Lifetime VIP',
          description: 'Blur photos until accepted, block creeps with AI, and chat free safely.',
          href: '/for-women',
          badge: 'Women-First',
        },
        {
          title: 'Browse Full Matrimony Directory',
          description: 'Filter matches by city, profession, community, or matrimony goal.',
          href: '/matrimony',
          badge: 'Directory',
        },
      ]}
    >
      {/* 1. Core Free Guarantees */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {[
          {
            icon: MessageCircle,
            color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50',
            title: 'Free Mutual-Match Chat & Calls',
            desc: 'Unlike pay-to-reply matrimony websites, mutually accepted matches message, share voice notes, and start in-app video calls cleanly for ₹0.',
          },
          {
            icon: Lock,
            color: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50',
            title: 'Blur Photos & Masked Phone Number',
            desc: 'Keep profile pictures blurred until you accept an interest. Never expose your WhatsApp or personal phone number to strangers or brokers.',
          },
          {
            icon: ShieldCheck,
            color: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50',
            title: 'Zero Telemarketer Sales Calls',
            desc: 'We never sell user phone leads to call centers. No annoying renewal reminders or pressure sales agents calling your family.',
          },
          {
            icon: Sparkles,
            color: 'text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/50',
            title: 'AI Partner Search + Kundali Milan',
            desc: 'Search naturally like "verified vegetarian doctor in Hyderabad" and compare 36-Guna Ashtakoot scores alongside deep values alignment.',
          },
          {
            icon: Crown,
            color: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50',
            title: 'Free Queen VIP for Women',
            desc: 'Women receive Lifetime Queen VIP access with AI Anti-Creep & Anti-Scam Shield and repeat-reporter quarantine built into every chat.',
          },
          {
            icon: Globe2,
            color: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50',
            title: 'Read-Only Family Biodata Links',
            desc: 'Share a clean, verified biodata link with parents or relatives so they can review credentials without accessing your private inbox.',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${item.color}`}>
                <Icon size={22} />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mb-2">{item.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
            </div>
          );
        })}
      </section>

      {/* 2. Side-by-Side Comparison Table */}
      <section className="rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 p-6 sm:p-8 shadow-sm">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-2">
          LifePartner AI vs. Paid Matrimony Websites
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
          See why singles and families across India and NRI hubs switch away from locked chat paywalls.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-gray-800 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-3 pr-4 font-bold">Feature</th>
                <th className="py-3 px-4 font-extrabold text-emerald-600 dark:text-emerald-400">LifePartner AI (Free)</th>
                <th className="py-3 pl-4 font-bold text-slate-500">Legacy Paid Portals</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
              {MATRIMONY_COMPARISON_ROWS.map((row) => (
                <tr key={row.feature}>
                  <td className="py-3.5 pr-4 font-semibold text-slate-800 dark:text-slate-200">{row.feature}</td>
                  <td className="py-3.5 px-4 font-bold text-emerald-700 dark:text-emerald-300">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 size={15} className="shrink-0" />
                      {row.lifepartner}
                    </span>
                  </td>
                  <td className="py-3.5 pl-4 text-slate-500 dark:text-slate-400">{row.traditional}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Browse Regional & Language Free Matrimony */}
      <section className="rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 p-6 sm:p-8 shadow-sm">
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white mb-2">
          Browse Regional &amp; Community Free Matrimony
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
          Jump straight into verified matches filtered by mother tongue, community values, or NRI location.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {REGIONAL_HUBS.map((hub) => (
            <Link
              key={hub.href}
              href={hub.href}
              className="p-3.5 rounded-xl bg-slate-50 dark:bg-gray-800/70 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-slate-200 dark:border-gray-700 hover:border-rose-300 text-sm font-bold text-slate-800 dark:text-slate-200 transition-all flex items-center justify-between group"
            >
              <span className="truncate">{hub.label}</span>
              <ArrowRight size={15} className="text-rose-500 shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          ))}
        </div>
      </section>
    </SeoGuideShell>
  );
}
