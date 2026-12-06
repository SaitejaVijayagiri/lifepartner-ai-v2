import React from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { ArrowRight, Crown, Lock, ShieldCheck, CheckCircle2, HelpCircle, Compass } from 'lucide-react';

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoRelatedLink {
  title: string;
  description: string;
  href: string;
  badge?: string;
}

interface SeoGuideShellProps {
  slug: string;
  breadcrumbLabel: string;
  eyebrow: string;
  headline: string;
  headlineAccent?: string;
  summary: string;
  schemaType?: 'Service' | 'WebPage';
  schemaName: string;
  schemaDescription: string;
  areaServed?: string | string[];
  femaleCtaHref?: string;
  femaleCtaLabel?: string;
  secondaryCtaHref?: string;
  secondaryCtaLabel?: string;
  faqs: SeoFaqItem[];
  relatedLinks: SeoRelatedLink[];
  children: React.ReactNode;
}

const DEFAULT_RELATED: SeoRelatedLink[] = [
  {
    title: '#1 Free Matrimony App',
    description: 'Free mutual-match chat, blurred photos & zero telemarketer spam.',
    href: '/free-matrimony',
    badge: 'Free Matrimony',
  },
  {
    title: 'Free 36-Guna Kundali Matching',
    description: 'Ashtakoot Milan, Manglik check & values alignment at zero cost.',
    href: '/kundli-matching',
    badge: 'Astrology',
  },
  {
    title: 'AI Matchmaking Platform',
    description: 'How values-first AI replaces endless swipe fatigue.',
    href: '/ai-matchmaking-platform',
    badge: 'Platform',
  },
  {
    title: 'Find a Life Partner Online',
    description: 'Step-by-step evaluation & safety playbook for serious singles.',
    href: '/find-a-life-partner-online',
    badge: 'Guide',
  },
  {
    title: 'Serious Relationship Platform in India',
    description: 'Intentional dating vs casual apps & legacy portals in Indian metros.',
    href: '/serious-relationship-platform-india',
    badge: 'India',
  },
  {
    title: 'AI Compatibility Matching',
    description: 'Psychometric, lifestyle, communication & optional Kundali insights.',
    href: '/ai-compatibility-matching',
    badge: 'Science',
  },
  {
    title: 'International Matrimony Platform',
    description: 'NRI & cross-border matchmaking across US, UK, Canada, UAE & SG.',
    href: '/international-matrimony-platform',
    badge: 'Global NRI',
  },
  {
    title: 'Compatible Partner in Hyderabad',
    description: 'Local insights across HITEC City, Gachibowli, Jubilee Hills & beyond.',
    href: '/find-compatible-partner-hyderabad',
    badge: 'Hyderabad',
  },
];

/**
 * Shared layout shell for high-intent SEO pillar pages: handles Navbar, Footer,
 * visible breadcrumbs, structured data (Service/WebPage, BreadcrumbList, FAQPage),
 * Women-First safety CTA, and hub-and-spoke internal linking.
 */
export default function SeoGuideShell({
  slug,
  breadcrumbLabel,
  eyebrow,
  headline,
  headlineAccent,
  summary,
  schemaType = 'WebPage',
  schemaName,
  schemaDescription,
  areaServed = 'Worldwide',
  femaleCtaHref,
  femaleCtaLabel = 'Join Free as Female (Queen VIP)',
  secondaryCtaHref,
  secondaryCtaLabel = 'Create Free Profile',
  faqs,
  relatedLinks,
  children,
}: SeoGuideShellProps) {
  const cleanSlug = slug.replace(/^\/+/, '');
  const canonicalUrl = `https://www.lifepartnerai.in/${cleanSlug}`;
  const defaultFemaleHref = `/register?new=true&gender=Female&utm_source=seo&utm_medium=${encodeURIComponent(cleanSlug)}`;
  const defaultGeneralHref = `/register?new=true&utm_source=seo&utm_medium=${encodeURIComponent(cleanSlug)}`;

  const primaryLd =
    schemaType === 'Service'
      ? {
          '@context': 'https://schema.org',
          '@type': 'Service',
          serviceType: 'Matchmaking & Relationship Compatibility Platform',
          name: schemaName,
          description: schemaDescription,
          url: canonicalUrl,
          areaServed,
          provider: {
            '@type': 'Organization',
            name: 'LifePartner AI',
            url: 'https://www.lifepartnerai.in',
          },
        }
      : {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: schemaName,
          description: schemaDescription,
          url: canonicalUrl,
          isPartOf: {
            '@type': 'WebSite',
            name: 'LifePartner AI',
            url: 'https://www.lifepartnerai.in',
          },
        };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://www.lifepartnerai.in',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: breadcrumbLabel,
        item: canonicalUrl,
      },
    ],
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  const displayRelated = (relatedLinks.length > 0 ? relatedLinks : DEFAULT_RELATED).filter(
    (item) => item.href !== `/${cleanSlug}`
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(primaryLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
      />

      <Navbar />

      <main className="flex-1 pt-24 pb-16">
        {/* Hero */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 text-center">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-6"
          >
            <Link href="/" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              Home
            </Link>
            <span>/</span>
            <span className="text-slate-800 dark:text-slate-200">{breadcrumbLabel}</span>
          </nav>

          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-bold mb-6">
            <ShieldCheck size={14} className="text-indigo-600 dark:text-indigo-400" />
            <span>{eyebrow}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight text-slate-900 dark:text-white max-w-4xl mx-auto">
            {headline}{' '}
            {headlineAccent && (
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-rose-600 via-purple-600 to-indigo-600">
                {headlineAccent}
              </span>
            )}
          </h1>

          <p className="mt-6 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-3xl mx-auto leading-relaxed">
            {summary}
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link
              href={femaleCtaHref || defaultFemaleHref}
              className="w-full sm:w-auto px-7 py-3.5 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-purple-600 text-white font-bold text-sm sm:text-base shadow-lg shadow-pink-500/20 hover:opacity-95 hover:scale-[1.02] transition-all flex items-center justify-center gap-2"
            >
              <Crown size={17} className="text-amber-200" />
              <span>{femaleCtaLabel}</span>
              <ArrowRight size={17} />
            </Link>
            <Link
              href={secondaryCtaHref || defaultGeneralHref}
              className="w-full sm:w-auto px-7 py-3.5 rounded-full bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 text-slate-800 dark:text-slate-100 font-bold text-sm sm:text-base hover:border-indigo-400 transition-all flex items-center justify-center gap-2"
            >
              <span>{secondaryCtaLabel}</span>
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 size={14} /> Free Registration &amp; Mutual Chat
            </span>
            <span className="flex items-center gap-1.5 text-pink-700 dark:text-pink-400">
              <Lock size={14} /> Blur-Until-Accept Photo Privacy
            </span>
            <span className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400">
              <ShieldCheck size={14} /> Masked Contacts &amp; Optional Selfie Check
            </span>
          </div>
        </section>

        {/* Page-specific original educational & conversion sections */}
        <div className="space-y-16">{children}</div>

        {/* FAQ Section */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mt-16">
          <div className="flex items-center justify-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <HelpCircle size={15} />
            <span>Common Questions</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-center text-slate-900 dark:text-white mb-8">
            Frequently Asked Questions
          </h2>
          <div className="space-y-4">
            {faqs.map((faq, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 shadow-sm"
              >
                <h3 className="font-bold text-base text-slate-900 dark:text-white mb-2">
                  {faq.question}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {faq.answer}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Internal Cross-Links (Hub & Spoke Navigation) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mt-16">
          <div className="bg-white dark:bg-gray-900 rounded-3xl border border-slate-200 dark:border-gray-800 p-6 sm:p-8 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-2">
              <Compass size={15} />
              <span>Explore Related Guides</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mb-6">
              Continue Planning Your Matchmaking Search
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayRelated.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-gray-800/70 border border-slate-200/80 dark:border-gray-700/70 hover:border-indigo-400 dark:hover:border-indigo-500 transition-all group"
                >
                  {item.badge && (
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 mb-2">
                      {item.badge}
                    </span>
                  )}
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                    {item.title} →
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {item.description}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
