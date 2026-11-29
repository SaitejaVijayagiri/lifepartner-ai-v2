import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { BrainCircuit, ShieldCheck, SlidersHorizontal, Sparkles, Lock, MessageSquare } from 'lucide-react';

export const metadata: Metadata = {
  title: 'AI Matchmaking Platform for Serious Relationships | LifePartner AI',
  description:
    'Discover how an AI matchmaking platform replaces endless swipe fatigue with values-based matching, privacy-first photo shields, and verified human profiles.',
  alternates: {
    canonical: 'https://www.lifepartnerai.in/ai-matchmaking-platform',
  },
  openGraph: {
    title: 'AI Matchmaking Platform for Serious Relationships | LifePartner AI',
    description:
      'Values-first AI matchmaking vs superficial swipe apps: learn how structured compatibility filters, anti-harassment moderation, and privacy controls work.',
    url: 'https://www.lifepartnerai.in/ai-matchmaking-platform',
    siteName: 'LifePartner AI',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AI Matchmaking Platform | LifePartner AI',
    description:
      'How AI matchmaking evaluates life values, boundaries, and communication fit instead of swipe engagement metrics.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const FAQS = [
  {
    question: 'How is an AI matchmaking platform different from traditional swiping apps?',
    answer:
      'Swipe apps rank profiles mostly on photo popularity and time-in-app engagement. A dedicated AI matchmaking platform filters hard dealbreakers first (age, intent, smoking, relocation willingness), compares written life expectations and personality traits using natural-language embeddings, and surfaces fewer, higher-intent introductions.',
  },
  {
    question: 'Does AI choose my partner automatically without my control?',
    answer:
      'No. Think of AI as an intelligent shortlisting assistant that explains why two people might align—saving you hours of filtering incompatible profiles. You decide whom to connect with, chat with, or invite to a video call.',
  },
  {
    question: 'What protects women from spam and harassment on LifePartner AI?',
    answer:
      'Phone numbers and email addresses stay hidden by default, photos can stay blurred until you accept a mutual connection, unverified photo-less accounts cannot blast unlimited cold DMs, and incoming messages pass through an automated anti-harassment and scam filter.',
  },
  {
    question: 'Do I have to pay just to message a mutual match?',
    answer:
      'No. Registration and mutual-match chat are free. Women also receive complimentary Lifetime Queen VIP perks—including unlimited direct messaging after adding a profile photo and completing a quick selfie verification check—while optional profile boosts and coin bundles remain completely optional.',
  },
  {
    question: 'How is profile authenticity checked on an AI matchmaking platform?',
    answer:
      'Accounts go through email OTP verification, profile completeness checks, and optional live selfie verification so members can tell the difference between unverified newcomers and selfie-reviewed profiles.',
  },
];

export default function AiMatchmakingPlatformPage() {
  return (
    <SeoGuideShell
      slug="ai-matchmaking-platform"
      breadcrumbLabel="AI Matchmaking Platform"
      eyebrow="Intelligent, Privacy-First Matchmaking"
      headline="An AI Matchmaking Platform Built for"
      headlineAccent="Real Compatibility, Not Swipe Fatigue"
      summary="Endless profile swiping rewards surface impressions, while legacy broker portals lock basic conversations behind expensive paywalls. Learn how modern AI matchmaking organizes your search around shared life values, clear boundaries, and safety."
      schemaType="Service"
      schemaName="LifePartner AI Matchmaking Platform"
      schemaDescription="Values-driven AI matchmaking platform combining natural-language compatibility ranking, blurred-until-accept photo privacy, and verified introductions."
      faqs={FAQS}
      relatedLinks={[
        {
          title: 'AI Compatibility Matching',
          description: 'Deep dive into psychometric, lifestyle, and optional Kundali signals.',
          href: '/ai-compatibility-matching',
          badge: 'Methodology',
        },
        {
          title: 'Find a Life Partner Online',
          description: 'Practical 7-step playbook from profile setup to a safe first coffee meetup.',
          href: '/find-a-life-partner-online',
          badge: 'Guide',
        },
        {
          title: 'Serious Relationship Platform in India',
          description: 'How Indian professionals bridge casual dating apps and traditional matrimony.',
          href: '/serious-relationship-platform-india',
          badge: 'India',
        },
        {
          title: 'International Matrimony Platform',
          description: 'Cross-border matchmaking for NRIs across US, UK, Canada, UAE & SG.',
          href: '/international-matrimony-platform',
          badge: 'NRI & Global',
        },
        {
          title: 'Compatible Partner in Hyderabad',
          description: 'Match across HITEC City, Gachibowli, Jubilee Hills & Secunderabad.',
          href: '/find-compatible-partner-hyderabad',
          badge: 'Hyderabad',
        },
        {
          title: 'Women-First Safety & Privacy Standards',
          description: 'How blurred photo shields, masked contacts, and Queen VIP protect women.',
          href: '/for-women',
          badge: 'For Women',
        },
      ]}
    >
      {/* 4-Stage Pipeline */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            How Values-Driven AI Matchmaking Works Under the Hood
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Instead of showing random profiles just to keep you scrolling, structured AI matchmaking narrows the pool through four transparent layers.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: <SlidersHorizontal size={22} />,
              step: 'Layer 01',
              title: 'Hard Dealbreakers First',
              body: 'Filters clear relationship intent (serious dating vs marriage), age boundaries, location flexibility, diet, smoking, and drinking habits before ranking.',
            },
            {
              icon: <BrainCircuit size={22} />,
              step: 'Layer 02',
              title: 'Written Expectation Fit',
              body: 'Semantic language models compare what you actually wrote about ambitions, dual-career respect, and lifestyle rhythm—not just drop-down checkboxes.',
            },
            {
              icon: <Sparkles size={22} />,
              step: 'Layer 03',
              title: 'Transparent Fit Reasoning',
              body: 'Surfaces concrete shared anchors (values, career empathy, family balance, and optional Vedic Kundali points) so your first message starts meaningfully.',
            },
            {
              icon: <ShieldCheck size={22} />,
              step: 'Layer 04',
              title: 'Proactive Safety Shield',
              body: 'Automated anti-creep scanning, blurred-until-accept photos, blocked-pair isolation, and live selfie verification checks keep low-intent accounts out.',
            },
          ].map((card) => (
            <div
              key={card.step}
              className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  {card.icon}
                </div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {card.step}
                </span>
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">{card.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{card.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Objective Comparison Table */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white dark:bg-gray-900 rounded-3xl border border-slate-200 dark:border-gray-800 shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-100 dark:border-gray-800">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              AI Matchmaking Platform vs Swipe Apps vs Legacy Portals
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Choosing the right search channel depends on how much privacy, intent clarity, and fee transparency you expect.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-gray-800/80 border-b border-slate-200 dark:border-gray-700 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-300">
                  <th className="p-4 font-bold">Evaluation Dimension</th>
                  <th className="p-4 font-bold">Casual Swipe Apps</th>
                  <th className="p-4 font-bold">Legacy Matrimony Portals</th>
                  <th className="p-4 font-bold text-indigo-700 dark:text-indigo-400">LifePartner AI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                <tr>
                  <td className="p-4 font-semibold text-slate-900 dark:text-white">Matching Signal</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Photo-first rapid swipes</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Static filters (salary/caste)</td>
                  <td className="p-4 font-medium text-emerald-700 dark:text-emerald-400">Values, written intent, lifestyle &amp; optional Kundali</td>
                </tr>
                <tr>
                  <td className="p-4 font-semibold text-slate-900 dark:text-white">Messaging Mutual Matches</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Free, low intent</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Often paywalled (₹3k–₹10k+)</td>
                  <td className="p-4 font-medium text-emerald-700 dark:text-emerald-400">Free mutual chat + complimentary Women VIP</td>
                </tr>
                <tr>
                  <td className="p-4 font-semibold text-slate-900 dark:text-white">Phone Privacy &amp; Brokers</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Hidden phone numbers</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Number exposure &amp; broker calls</td>
                  <td className="p-4 font-medium text-emerald-700 dark:text-emerald-400">Masked phone numbers &amp; zero telemarketer spam</td>
                </tr>
                <tr>
                  <td className="p-4 font-semibold text-slate-900 dark:text-white">Photo Visibility Control</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Public to all nearby users</td>
                  <td className="p-4 text-slate-600 dark:text-slate-400">Basic request toggle</td>
                  <td className="p-4 font-medium text-emerald-700 dark:text-emerald-400">Blurred-until-accept default shield for women</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Practical Privacy Highlight */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-2 gap-6">
          <div className="p-7 rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm space-y-3">
            <div className="w-10 h-10 rounded-xl bg-pink-50 dark:bg-pink-950 text-pink-600 dark:text-pink-400 flex items-center justify-center">
              <Lock size={20} />
            </div>
            <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Consent-First Photo &amp; Contact Controls
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Serious searchers—especially working women—frequently avoid online platforms because of colleagues spotting photos or strangers pushing for WhatsApp numbers in the first message. With blur-until-accept privacy enabled, your clearest photos remain shielded until a connection is approved, and voice/video conversations happen inside the app without disclosing personal phone digits.
            </p>
          </div>
          <div className="p-7 rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <MessageSquare size={20} />
            </div>
            <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Readiness Matters More Than Algorithm Hype
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              No algorithm can predict chemistry from an empty profile. Writing three honest sentences about your weekend routine, career priorities, and household expectations gives both semantic AI and genuine matches the context required to make meaningful introductions. You can even generate a{' '}
              <Link href="/for-women" className="text-indigo-600 dark:text-indigo-400 font-semibold underline">
                privacy-protected Female VIP profile
              </Link>{' '}
              and share read-only family biodata summaries only when you are ready.
            </p>
          </div>
        </div>
      </section>
    </SeoGuideShell>
  );
}
