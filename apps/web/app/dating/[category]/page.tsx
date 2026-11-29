import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { getDirectoryItemsForCategory, VALID_SEO_CATEGORIES } from '@/lib/seoDirectories';
import { ArrowRight, Compass, ShieldCheck } from 'lucide-react';

interface PageProps {
  params: { category: string };
}

const titleCase = (str: string) => str.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const category = params.category.toLowerCase();
  if (!VALID_SEO_CATEGORIES.includes(category as any)) {
    return { title: 'Directory Not Found | LifePartner AI' };
  }

  const label = titleCase(category);
  const canonical = `https://www.lifepartnerai.in/dating/${category}`;

  return {
    title: `Serious Matchmaking & Dating by ${label} | LifePartner AI`,
    description: `Connect with serious, marriage-minded singles by ${label.toLowerCase()} with privacy controls and masked contact security.`,
    alternates: { canonical },
    robots: category === 'community' ? { index: false, follow: true } : undefined,
    openGraph: {
      title: `Serious Matchmaking & Dating by ${label} | LifePartner AI`,
      description: `Intentional dating & compatibility matching by ${label.toLowerCase()}.`,
      url: canonical,
      siteName: 'LifePartner AI',
      type: 'website',
    },
  };
}

export default function DatingCategoryIndexPage({ params }: PageProps) {
  const category = params.category.toLowerCase();
  if (!VALID_SEO_CATEGORIES.includes(category as any)) {
    notFound();
  }

  const label = titleCase(category);
  const items = getDirectoryItemsForCategory('dating', category);

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.lifepartnerai.in' },
      { '@type': 'ListItem', position: 2, name: 'Dating', item: 'https://www.lifepartnerai.in/dating' },
      { '@type': 'ListItem', position: 3, name: label, item: `https://www.lifepartnerai.in/dating/${category}` },
    ],
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      <Navbar />

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        <nav aria-label="Breadcrumb" className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-6 flex items-center gap-2">
          <Link href="/" className="hover:text-indigo-600">Home</Link>
          <span>/</span>
          <Link href="/dating" className="hover:text-indigo-600">Dating</Link>
          <span>/</span>
          <span className="text-slate-800 dark:text-slate-200">{label}</span>
        </nav>

        <div className="max-w-3xl mb-10">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-2">
            <Compass size={14} />
            <span>Intentional Dating Directory</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
            Serious Dating by {label}
          </h1>
          <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Meet verified commitment-focused singles by {label.toLowerCase()} with automated harassment filters and blurred-until-accept photos.
          </p>
        </div>

        {items.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-12">
            {items.map((item) => (
              <Link
                key={item.slug}
                href={`/dating/${category}/${item.slug}`}
                className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 hover:border-indigo-400 transition-all flex items-center justify-between group shadow-sm"
              >
                <span className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors">
                  {item.label}
                </span>
                <ArrowRight size={16} className="text-slate-400 group-hover:text-indigo-600" />
              </Link>
            ))}
          </div>
        ) : (
          <div className="p-8 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 mb-12">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Looking for community-based matchmaking? Browse our dedicated{' '}
              <Link href="/matrimony/community" className="text-indigo-600 font-bold underline">
                Matrimony by Community directory
              </Link>
              .
            </p>
          </div>
        )}

        <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck size={20} className="text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-base">Explore Relationship Guides</h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Learn how intentional Indian matchmaking works without swipe burnout.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/serious-relationship-platform-india" className="px-4 py-2 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold">
              Serious Relationships India
            </Link>
            <Link href="/find-a-life-partner-online" className="px-4 py-2 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold">
              Find Partner Playbook
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
