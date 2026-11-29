import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { CheckCircle2, AlertTriangle, Video, ShieldAlert, FileCheck2, Coffee } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Find a Life Partner Online Safely & Intentionally | LifePartner AI',
  description:
    'A practical step-by-step guide to finding a compatible life partner online: defining non-negotiables, spotting red flags early, verifying identity, and meeting safely.',
  alternates: {
    canonical: 'https://www.lifepartnerai.in/find-a-life-partner-online',
  },
  openGraph: {
    title: 'Find a Life Partner Online Safely & Intentionally | LifePartner AI',
    description:
      'Follow a proven 7-stage evaluation and safety checklist to find a genuine life partner online without scam risks or endless timepass chats.',
    url: 'https://www.lifepartnerai.in/find-a-life-partner-online',
    siteName: 'LifePartner AI',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'How to Find a Life Partner Online | LifePartner AI',
    description:
      'Step-by-step evaluation playbook for serious marriage & relationship searchers.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const FAQS = [
  {
    question: 'What is the biggest mistake people make when trying to find a life partner online?',
    answer:
      'Treating compatibility like a shopping checklist of superficial traits (height, salary bracket, photo angles) while skipping alignment on daily habits, financial transparency, conflict style, and family involvement until months later.',
  },
  {
    question: 'How soon should you move from text chat to a call or video conversation?',
    answer:
      'Aim for a short 15-minute in-app audio or HD video call within 5 to 7 days of steady texting. Video calls confirm real identity, voice warmth, and conversational ease without needing to disclose your personal phone number or WhatsApp.',
  },
  {
    question: 'What warning signs indicate a fake profile or timepass match?',
    answer:
      'Watch out for immediate requests to move to Telegram/WhatsApp before establishing basic rapport, overly polished photos accompanied by zero personal details, dodging questions about city or daily routine, or any mention of financial emergencies or investment opportunities.',
  },
  {
    question: 'Can parents or siblings help review profiles safely without leaking personal chats?',
    answer:
      'Yes. On LifePartner AI, candidates can share a dedicated read-only Family Biodata Link (?family=1) summarizing education, career, values, and background—while keeping private messages and phone digits completely protected.',
  },
  {
    question: 'How can women stay physically safe on a first in-person meeting?',
    answer:
      'Meet during daylight in a busy public cafe, arrange your own commute rather than sharing rides on day one, keep early communication inside the platform, and use the built-in Angel Timer and emergency location check-in feature.',
  },
];

export default function FindLifePartnerOnlinePage() {
  return (
    <SeoGuideShell
      slug="find-a-life-partner-online"
      breadcrumbLabel="Find a Life Partner Online"
      eyebrow="Evidence-Backed Search Blueprint"
      headline="How to Find a Life Partner Online"
      headlineAccent="Without Guesswork or Safety Risks"
      summary="Finding someone for a lifetime decision takes more than creating an account and waiting for likes. Use this structured 7-stage evaluation framework to clarify your dealbreakers, filter real intent in the first week, verify identity privately, and meet safely."
      schemaType="WebPage"
      schemaName="Find a Life Partner Online Safely & Intentionally"
      schemaDescription="Practical guide covering readiness criteria, red-flag detection, masked video screening, family biodata sharing, and safe first meetups."
      faqs={FAQS}
      relatedLinks={[
        {
          title: 'AI Matchmaking Platform',
          description: 'See how semantic matching replaces random swipe sorting.',
          href: '/ai-matchmaking-platform',
          badge: 'Platform',
        },
        {
          title: 'AI Compatibility Matching',
          description: 'Understand the 5 dimensions behind long-term partner compatibility.',
          href: '/ai-compatibility-matching',
          badge: 'Compatibility',
        },
        {
          title: 'Serious Relationship Platform in India',
          description: 'Avoid casual swipe fatigue while staying independent from broker calls.',
          href: '/serious-relationship-platform-india',
          badge: 'India',
        },
        {
          title: 'International Matrimony Platform',
          description: 'Manage cross-border time zones, visas, and family introductions smoothly.',
          href: '/international-matrimony-platform',
          badge: 'Global NRI',
        },
        {
          title: 'Compatible Partner in Hyderabad',
          description: 'Neighborhoods, tech/pharma hubs & safe public meetup spots in Hyderabad.',
          href: '/find-compatible-partner-hyderabad',
          badge: 'Hyderabad',
        },
        {
          title: 'Platform Safety Guide & Tools',
          description: 'Read our complete breakdown of scam shields, reporting, and Angel Timer.',
          href: '/safety',
          badge: 'Safety Kit',
        },
      ]}
    >
      {/* 6 Practical Steps Grid */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            The 6-Stage Intention &amp; Verification Playbook
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Follow these checkpoints in sequence so you invest emotional energy only in verified, mutually respectful matches.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              icon: <FileCheck2 size={20} />,
              stage: 'Stage 1',
              title: 'Separate Preferences from Non-Negotiables',
              desc: 'Write down 3 true non-negotiables (e.g., mutual career respect, timeline to marriage, city flexibility, smoking stance) and keep secondary preferences flexible so you do not filter out great matches prematurely.',
            },
            {
              icon: <CheckCircle2 size={20} />,
              stage: 'Stage 2',
              title: 'Lead With Specific, Grounded Bio Prompts',
              desc: 'Generic phrases like "simple & caring" attract low-effort greetings. Share what a normal Saturday looks like, what values guide major life choices, and what kind of teammate you want to build a home with.',
            },
            {
              icon: <ShieldAlert size={20} />,
              stage: 'Stage 3',
              title: 'Prioritize Selfie-Reviewed & Complete Profiles',
              desc: 'Look for candidates with consistent details across bio, work/education background, and live selfie verification rather than relying solely on heavily filtered portraits.',
            },
            {
              icon: <Video size={20} />,
              stage: 'Stage 4',
              title: 'Do an Early 15-Min In-App Video Check',
              desc: 'Before sharing personal WhatsApp numbers, run a quick encrypted in-app call. Voice tone, eye contact, and active listening clarify chemistry faster than two weeks of surface texting.',
            },
            {
              icon: <AlertTriangle size={20} />,
              stage: 'Stage 5',
              title: 'Test Alignment Before Family Pressure Builds',
              desc: 'Calmly discuss finances, relocation boundaries, household responsibility sharing, and parental expectations before escalating to formal family ceremonies.',
            },
            {
              icon: <Coffee size={20} />,
              stage: 'Stage 6',
              title: 'First Meetup: Public, Daytime & Tracked',
              desc: 'Choose a well-lit daytime cafe, travel independently, keep personal digits private until trust is earned, and turn on Angel Timer safety check-ins so a trusted friend knows you returned safely.',
            },
          ].map((item) => (
            <div
              key={item.stage}
              className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                  {item.icon}
                </span>
                <span className="text-xs font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  {item.stage}
                </span>
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">{item.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Red Flags vs Green Flags Field Guide */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-2 gap-6">
          <div className="p-7 rounded-3xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 space-y-4">
            <h2 className="text-xl font-extrabold text-rose-900 dark:text-rose-200">
              Early Warning Signals (Pause or Block)
            </h2>
            <ul className="space-y-2.5 text-sm text-rose-950/90 dark:text-rose-100/90 list-disc pl-5">
              <li>Pushing to move off-app to WhatsApp or Telegram within the first few messages.</li>
              <li>Love-bombing within 48 hours combined with vague answers about work or family.</li>
              <li>Ignoring explicit photo boundaries or reacting defensively when you set a boundary.</li>
              <li>Any discussion involving crypto investments, urgent loans, or customs/travel transfers.</li>
            </ul>
          </div>

          <div className="p-7 rounded-3xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 space-y-4">
            <h2 className="text-xl font-extrabold text-emerald-900 dark:text-emerald-200">
              Green Flags of Serious Match Intent
            </h2>
            <ul className="space-y-2.5 text-sm text-emerald-950/90 dark:text-emerald-100/90 list-disc pl-5">
              <li>Respects staying inside in-app masked chat &amp; video until both feel comfortable.</li>
              <li>Asks thoughtful follow-up questions about your goals, routine, and family values.</li>
              <li>Transparent about timeline to marriage, city flexibility, and parental readiness.</li>
              <li>Consistent pacing—follows through on scheduled calls without disappearing for days.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Helpful Internal CTA Note */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <div className="p-8 rounded-3xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm space-y-3">
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            Need Privacy Before Sharing With Extended Family?
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Women on LifePartner AI keep default blurred-until-accept photos and receive complimentary Queen VIP after a quick profile photo &amp; selfie check. Ready to start? Check our{' '}
            <Link href="/ai-compatibility-matching" className="text-indigo-600 dark:text-indigo-400 font-semibold underline">
              AI compatibility dimensions
            </Link>{' '}
            or create a free account above.
          </p>
        </div>
      </section>
    </SeoGuideShell>
  );
}
