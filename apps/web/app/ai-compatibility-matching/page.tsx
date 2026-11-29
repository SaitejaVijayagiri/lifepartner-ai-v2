import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { Scale, Heart, Sparkles, Compass, Clock, ShieldCheck } from 'lucide-react';

export const metadata: Metadata = {
  title: 'AI Compatibility Matching: Values & Relationship Science | LifePartner AI',
  description:
    'Learn how AI compatibility matching goes beyond surface filters to evaluate communication style, financial mindset, lifestyle rhythm, and optional Vedic harmony.',
  alternates: {
    canonical: 'https://www.lifepartnerai.in/ai-compatibility-matching',
  },
  openGraph: {
    title: 'AI Compatibility Matching: Values & Relationship Science | LifePartner AI',
    description:
      'See the 5 dimensions behind long-term partner compatibility—and what even the smartest score cannot replace before a real conversation.',
    url: 'https://www.lifepartnerai.in/ai-compatibility-matching',
    siteName: 'LifePartner AI',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AI Compatibility Matching | LifePartner AI',
    description:
      'Understanding psychometric, lifestyle, communication, and optional Vedic compatibility signals.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const FAQS = [
  {
    question: 'What factors should strong AI compatibility matching evaluate beyond height and income?',
    answer:
      'Long-term marriage satisfaction correlates closely with conflict-handling temperament, financial habits (saving vs spending), career supportiveness, family boundary expectations, daily lifestyle rhythm (diet, sleep, social energy), and shared relationship timelines.',
  },
  {
    question: 'Can AI compatibility matching guarantee a happy marriage on its own?',
    answer:
      'No algorithm guarantees chemistry by itself. AI compatibility narrows a massive pool to candidates who already align on non-negotiables and core life values, saving months of trial-and-error. You still validate emotional warmth and trust through voice and video conversations.',
  },
  {
    question: 'How does LifePartner AI combine modern compatibility with Vedic Kundali Milan?',
    answer:
      'For members who value cultural astrology traditions, profiles can optionally include birth date, time, and place to calculate traditional 36-Guna Ashtakoot scores alongside personality and written-intent compatibility.',
  },
  {
    question: 'Why do opposites often look exciting early on yet struggle later?',
    answer:
      'Noticeable differences can spark initial curiosity, but wide gaps in core money discipline, cleanliness/routine, emotional reassurance needs, or relocation priorities frequently create friction in year two of marriage.',
  },
  {
    question: 'What can I enter in my profile so compatibility scores work accurately?',
    answer:
      'Fill in your honest expectations prompt—describing how you handle work-life balance, family roles, and day-to-day weekend rhythm—rather than leaving bio prompts blank or generic.',
  },
];

const DIMENSIONS = [
  {
    icon: <Scale size={20} />,
    title: '1. Life Architecture & Financial Mindset',
    points: [
      'Dual-career encouragement vs rigid role expectations',
      'Saving discipline, debt comfort, and shared budgeting style',
      'Long-term city flexibility vs hometown/family proximity',
    ],
  },
  {
    icon: <Heart size={20} />,
    title: '2. Conflict Resolution & Communication',
    points: [
      'Calm dialogue vs silent stonewalling during disagreements',
      'Need for daily check-ins vs independent focus hours',
      'Emotional warmth and willingness to apologize cleanly',
    ],
  },
  {
    icon: <Clock size={20} />,
    title: '3. Everyday Household Rhythm',
    points: [
      'Diet compatibility (Vegetarian, Eggetarian, Non-Veg kitchens)',
      'Smoking, alcohol, fitness, and sleep schedule preferences',
      'Introvert vs extrovert weekend and social battery needs',
    ],
  },
  {
    icon: <Compass size={20} />,
    title: '4. Family Boundaries & Traditions',
    points: [
      'Living arrangement preferences (nuclear vs joint family openness)',
      'How extended families participate in major life decisions',
      'Respect across cultural, linguistic, or regional backgrounds',
    ],
  },
];

export default function AiCompatibilityMatchingPage() {
  return (
    <SeoGuideShell
      slug="ai-compatibility-matching"
      breadcrumbLabel="AI Compatibility Matching"
      eyebrow="Transparent Compatibility Framework"
      headline="AI Compatibility Matching That Evaluates"
      headlineAccent="How You Actually Live Together"
      summary="Matching solely on photographs or generic biodata bullet points misses what determines relationship peace years after the wedding. Understand the practical compatibility pillars that predict durable partnership—and where human judgment still leads."
      schemaType="WebPage"
      schemaName="AI Compatibility Matching Methodology"
      schemaDescription="Breakdown of multi-dimensional relationship compatibility: values, financial philosophy, conflict style, everyday lifestyle, and optional 36-Guna Vedic Kundali harmony."
      faqs={FAQS}
      relatedLinks={[
        {
          title: 'AI Matchmaking Platform',
          description: 'See our 4-layer matching & safety pipeline in action.',
          href: '/ai-matchmaking-platform',
          badge: 'Platform',
        },
        {
          title: 'Find a Life Partner Online',
          description: 'Turn high-compatibility intros into safe video & cafe meetings.',
          href: '/find-a-life-partner-online',
          badge: 'Guide',
        },
        {
          title: 'Serious Relationship Platform in India',
          description: 'Designed for commitment-focused Indian metro professionals.',
          href: '/serious-relationship-platform-india',
          badge: 'India',
        },
        {
          title: 'International Matrimony Platform',
          description: 'Evaluate cross-border lifestyle, visa & cultural synergy.',
          href: '/international-matrimony-platform',
          badge: 'NRI & Global',
        },
        {
          title: 'Compatible Partner in Hyderabad',
          description: 'Meet compatible tech, pharma & cosmopolitan partners locally.',
          href: '/find-compatible-partner-hyderabad',
          badge: 'Hyderabad',
        },
        {
          title: 'How Women Stay Protected',
          description: 'Blur-until-accept photos, masked phone numbers & AI safety shield.',
          href: '/for-women',
          badge: 'Safety First',
        },
      ]}
    >
      {/* 4 Core Compatibility Pillars */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Four Dimensions Beyond Surface Biodata
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Strong compatibility comes from comparing everyday alignment across financial habits, communication temperament, lifestyle, and family boundaries.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {DIMENSIONS.map((dim) => (
            <div
              key={dim.title}
              className="p-7 rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                  {dim.icon}
                </div>
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">{dim.title}</h3>
              </div>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
                {dim.points.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Honest Boundaries + Optional Kundali */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-2 gap-6">
          <div className="p-7 rounded-3xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <Sparkles size={14} />
              <span>Optional Tradition + Science</span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Pairing Psychometric Clarity With Vedic Kundali Insights
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              Many Indian and NRI families appreciate traditional 36-Guna Ashtakoot Guna Milan for elder peace of mind, while the couple wants confidence in modern emotional compatibility. We calculate optional Kundali scores cleanly alongside written lifestyle compatibility without forcing caste or superstition onto members who prefer modern matching.
            </p>
          </div>

          <div className="p-7 rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <ShieldCheck size={14} />
              <span>What Algorithms Cannot Measure</span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Test Real Chemistry on a 15-Minute In-App Call
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Even a 92% written compatibility score cannot tell you how relaxed you feel talking after a stressful workday. That is why every verified female member gets complimentary Queen VIP video calling—and every member gets free mutual-match video chat—to validate real presence before sharing a single phone digit.{' '}
              <Link href="/find-a-life-partner-online" className="text-indigo-600 dark:text-indigo-400 font-semibold underline">
                Read our 6-stage video &amp; meetup checklist
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </SeoGuideShell>
  );
}
