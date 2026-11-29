import { Metadata } from 'next';
import Link from 'next/link';
import SeoGuideShell from '@/components/SeoGuideShell';
import { api } from '@/lib/api';
import { MapPin, Building2, Coffee, Lock, Globe2 } from 'lucide-react';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Find a Compatible Partner in Hyderabad | LifePartner AI',
  description:
    'Meet verified marriage-minded singles across HITEC City, Gachibowli, Jubilee Hills, Banjara Hills & Secunderabad with blurred-photo privacy and zero broker fees.',
  alternates: {
    canonical: 'https://www.lifepartnerai.in/find-compatible-partner-hyderabad',
  },
  openGraph: {
    title: 'Find a Compatible Partner in Hyderabad | LifePartner AI',
    description:
      'Values-first matchmaking for Hyderabad tech, pharma, finance & NRI professionals—featuring blurred photo controls, masked calling & safe public meetup guidelines.',
    url: 'https://www.lifepartnerai.in/find-compatible-partner-hyderabad',
    siteName: 'LifePartner AI',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Find a Compatible Partner in Hyderabad | LifePartner AI',
    description:
      'Safe local matchmaking in Hyderabad without telemarketer brokers or public phone leaks.',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

const FAQS = [
  {
    question: 'How does LifePartner AI help Hyderabad singles meet compatible partners safely?',
    answer:
      'Unlike call-center matrimony portals that sell user phone numbers or casual apps with low marriage intent, LifePartner AI matches Hyderabad candidates on career support, values, optional Kundali alignment, and life goals—while keeping phone numbers masked and female photos blurred until accepted.',
  },
  {
    question: 'Which Hyderabad neighborhoods and professional hubs are represented?',
    answer:
      'Members connect across West Hyderabad tech corridors (HITEC City, Gachibowli, Financial District, Kondapur, Madhapur), Jubilee Hills, Banjara Hills, Begumpet, Secunderabad, Miyapur, and Kondapur—as well as Telugu & Hyderabadi NRIs in the US, UK, UAE, and Australia.',
  },
  {
    question: 'Is LifePartner AI only for Telugu matrimony or all communities in Hyderabad?',
    answer:
      'Hyderabad is wonderfully cosmopolitan. You can match across Telugu, Hindi, Urdu, Tamil, Kannada, Marathi, and pan-Indian backgrounds—filtering strictly by language, values, profession, or community preference as you choose.',
  },
  {
    question: 'What are safe places and habits for a first meeting in Hyderabad?',
    answer:
      'Always keep initial chats and a brief video call inside the app first. For a first coffee, choose well-known daytime public cafes in Jubilee Hills, Banjara Hills, or Gachibowli, arrange your own metro/cab ride, and enable Angel Timer safety check-ins.',
  },
  {
    question: 'Can families from Telangana & Andhra Pradesh review profiles without accessing private DMs?',
    answer:
      'Yes. You can share a dedicated read-only Family Biodata Link (?family=1) summarizing background, education, work, and values with parents while keeping direct conversations completely private.',
  },
];

const HYDERABAD_HUBS = [
  {
    area: 'HITEC City, Madhapur & Kondapur',
    detail: 'Software engineers, product designers & SaaS professionals balancing fast work weeks and weekend family time.',
  },
  {
    area: 'Gachibowli & Financial District',
    detail: 'Fintech specialists, global GCC leaders & pharma researchers valuing dual-career equality.',
  },
  {
    area: 'Jubilee Hills & Banjara Hills',
    detail: 'Entrepreneurs, doctors, architects & established business/service families seeking values alignment.',
  },
  {
    area: 'Secunderabad, Begumpet & Tarnaka',
    detail: 'Public sector, academic, medical & defense-heritage families preferring grounded sincerity.',
  },
];

export default async function FindCompatiblePartnerHyderabadPage() {
  let matches: any[] = [];
  try {
    const res = await api.matches.getPublicPreviews('location', 'hyderabad');
    if (res && Array.isArray(res.matches)) {
      matches = res.matches.slice(0, 4);
    }
  } catch {
    // Render guide cleanly even if preview endpoint is unreachable during build
  }

  return (
    <SeoGuideShell
      slug="find-compatible-partner-hyderabad"
      breadcrumbLabel="Compatible Partner in Hyderabad"
      eyebrow="Hyderabad Local Matchmaking Guide"
      headline="Find a Compatible Partner in Hyderabad"
      headlineAccent="With Local Context & Privacy First"
      summary="Whether you work in HITEC City or Gachibowli tech corridors, Genome Valley life sciences, or family businesses in Banjara Hills and Secunderabad, meeting a life partner in Hyderabad should respect both modern career autonomy and family warmth."
      schemaType="Service"
      schemaName="Find a Compatible Partner in Hyderabad - LifePartner AI"
      schemaDescription="Privacy-first AI matchmaking for verified singles and families across Hyderabad, Telangana—featuring blurred-photo privacy, masked phone contacts, and optional Kundali harmony."
      areaServed="Hyderabad, Telangana, India"
      femaleCtaHref="/register?new=true&gender=Female&country=India&utm_source=seo&utm_medium=find-compatible-partner-hyderabad"
      secondaryCtaHref="/register?new=true&country=India&utm_source=seo&utm_medium=find-compatible-partner-hyderabad"
      faqs={FAQS}
      relatedLinks={[
        {
          title: 'Serious Relationship Platform in India',
          description: 'Explore intentional relationship standards across major Indian metros.',
          href: '/serious-relationship-platform-india',
          badge: 'Pan-India',
        },
        {
          title: 'Hyderabad Matrimony Directory',
          description: 'Browse community & profession filters for Hyderabad matrimony.',
          href: '/matrimony/location/hyderabad',
          badge: 'Directory',
        },
        {
          title: 'International Matrimony Platform',
          description: 'Connect with Telugu & Hyderabad-origin NRIs across US, UK & Dubai.',
          href: '/international-matrimony-platform',
          badge: 'NRI Connect',
        },
        {
          title: 'Find a Life Partner Online',
          description: 'Use our 6-stage vetting & first-coffee meetup playbook.',
          href: '/find-a-life-partner-online',
          badge: 'Safety Guide',
        },
        {
          title: 'AI Compatibility Matching',
          description: 'Understand lifestyle, communication & 36-Guna compatibility scores.',
          href: '/ai-compatibility-matching',
          badge: 'Science',
        },
        {
          title: 'AI Matchmaking Platform',
          description: 'Why values-based AI shortlists outperform repetitive swiping.',
          href: '/ai-matchmaking-platform',
          badge: 'Platform',
        },
      ]}
    >
      {/* Grounded Local Hyderabad Hubs */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-2">
            <Building2 size={14} />
            <span>Across Greater Hyderabad</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Where Hyderabad Professionals &amp; Families Connect
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Commute distance, hybrid schedules, and lifestyle pace across East and West Hyderabad shape daily married life more than most biodatas acknowledge.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          {HYDERABAD_HUBS.map((hub) => (
            <div
              key={hub.area}
              className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <MapPin size={19} />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{hub.area}</h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{hub.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Anonymized Preview Profiles When Available */}
      {matches.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-2">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                Recent Privacy-Protected Profiles in Hyderabad
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Private photos stay blurred until a mutual connection is accepted.
              </p>
            </div>
            <Link
              href="/register?new=true&utm_source=seo&utm_medium=hyderabad-previews"
              className="text-sm font-bold text-rose-600 dark:text-rose-400 hover:underline"
            >
              View Full Hyderabad Matches →
            </Link>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
            {matches.map((m: any) => (
              <div
                key={m.id}
                className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 overflow-hidden shadow-sm"
              >
                <div className="aspect-[4/5] bg-slate-100 dark:bg-gray-800 relative overflow-hidden">
                  <img
                    src={m.isBlurred ? '/avatar-fallback.svg' : m.photoUrl || '/avatar-fallback.svg'}
                    alt={`${m.role || 'Member'} in Hyderabad`}
                    className={`w-full h-full object-cover ${m.isBlurred ? 'blur-xl scale-110 opacity-80' : 'blur-[2px] opacity-90'}`}
                  />
                </div>
                <div className="p-3.5">
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {String(m.name || 'Member').split(' ')[0]}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {m.age ? `${m.age} yrs • ` : ''}{m.role || 'Verified Member'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate mt-1">📍 {m.location || 'Hyderabad'}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Safe Hyderabad First Meetup & Family Privacy */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-3 gap-5">
          <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Coffee size={18} />
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Daytime Cafe Etiquette</h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Pick busy daytime venues around Jubilee Hills, Banjara Hills, or Financial District, commute independently, and verify rapport over an in-app video call first.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-pink-50 dark:bg-pink-950 text-pink-600 dark:text-pink-400 flex items-center justify-center">
              <Lock size={18} />
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">No Phone Number Leaks</h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Your WhatsApp and mobile digits never appear publicly, and women automatically receive Blur-Until-Accept photo locks plus complimentary Queen VIP perks.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Globe2 size={18} />
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Hyderabad ↔ Global NRI</h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Open to relocating or welcoming a partner from the US, UK, UAE, or Australia? Filter seamlessly across local Hyderabad and diaspora NRI matches together.
            </p>
          </div>
        </div>
      </section>
    </SeoGuideShell>
  );
}
