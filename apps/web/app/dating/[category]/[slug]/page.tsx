import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import ShareButton from '@/components/ShareButton';
import { isCuratedIndexableSlug, VALID_SEO_CATEGORIES } from '@/lib/seoDirectories';

// Incremental Static Regeneration for blazing fast Googlebot crawl speeds (revalidate daily)
export const revalidate = 86400;

interface PageProps {
    params: {
        category: string;
        slug: string;
    };
}

// Helper for Title Case
const titleCase = (str: string) => str.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

// 1. GENERATE METADATA (Server Side)
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const category = params.category.toLowerCase();
    const slug = params.slug.toLowerCase();
    if (!VALID_SEO_CATEGORIES.includes(category as any)) {
        return { title: 'Page Not Found | LifePartner AI', robots: { index: false, follow: false } };
    }

    const displayValue = titleCase(slug);
    const isCurated = isCuratedIndexableSlug('dating', category, slug);
    let hasLiveMatches = isCurated;
    if (!isCurated) {
        try {
            const res = await api.matches.getPublicPreviews(category, slug);
            hasLiveMatches = Array.isArray(res?.matches) && res.matches.length > 0;
        } catch {
            hasLiveMatches = false;
        }
    }

    const title = category === 'location'
        ? `Serious Matchmaking in ${displayValue} | LifePartner AI`
        : `Intentional Relationships: ${displayValue} | LifePartner AI`;

    const description = `Connect with serious, marriage-minded singles in ${displayValue}. Free mutual-match chat, complimentary Queen VIP for women, blurred-photo privacy, and masked contact security.`;

    return {
        title,
        description,
        robots: hasLiveMatches ? undefined : { index: false, follow: true },
        openGraph: {
            title,
            description,
            images: ['https://www.lifepartnerai.in/opengraph-image'],
        },
        alternates: {
            canonical: `https://www.lifepartnerai.in/dating/${category}/${slug}`,
        }
    };
}

// 2. SERVER COMPONENT (Async Page)
export default async function SEODatingPage({ params }: PageProps) {
    const category = params.category.toLowerCase();
    const slug = params.slug.toLowerCase();
    if (!VALID_SEO_CATEGORIES.includes(category as any)) {
        notFound();
    }
    const displayValue = titleCase(slug);
    const displayCategory = titleCase(category);

    // Fetch Data on Server
    let matches = [];
    try {
        const res = await api.matches.getPublicPreviews(category, slug);
        matches = res.matches || [];
    } catch (e) {
        console.error("SEO Dating Page Fetch Error", e);
    }

    // 3. JSON-LD SCHEMAS (DatingService + BreadcrumbList)
    const datingServiceLd = {
        "@context": "https://schema.org",
        "@type": "DatingService",
        "name": `Serious Matchmaking in ${displayValue}`,
        "description": `Browse serious, privacy-protected profiles in ${displayValue}.`,
        "url": `https://www.lifepartnerai.in/dating/${category}/${slug}`,
        "areaServed": displayCategory === 'Location' ? displayValue : 'Worldwide',
        "offers": {
            "@type": "Offer",
            "price": "0",
            "priceCurrency": "USD",
            "name": "Free Account & Mutual Match Chat (Queen VIP Free for Women)"
        }
    };

    const breadcrumbLd = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": 1,
                "name": "Home",
                "item": "https://www.lifepartnerai.in"
            },
            {
                "@type": "ListItem",
                "position": 2,
                "name": "Dating",
                "item": "https://www.lifepartnerai.in/dating"
            },
            {
                "@type": "ListItem",
                "position": 3,
                "name": displayCategory,
                "item": `https://www.lifepartnerai.in/dating/${category}`
            },
            {
                "@type": "ListItem",
                "position": 4,
                "name": displayValue,
                "item": `https://www.lifepartnerai.in/dating/${category}/${slug}`
            }
        ]
    };

    return (
        <div className="min-h-[100dvh] bg-slate-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
            {/* Inject Structured Data Schemas */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(datingServiceLd).replace(/</g, '\\u003c') }}
            />
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, '\\u003c') }}
            />

            {/* 1. Hero Section */}
            <div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white pt-24 pb-16 px-6 text-center relative overflow-hidden">
                {/* Background Pattern */}
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10"></div>

                <div className="relative z-10">
                    <h1 className="text-4xl md:text-6xl font-extrabold mb-6 shadow-sm">
                        {displayCategory === 'Location' ? (
                            <>Serious Dating in <span className="text-yellow-300">{displayValue}</span></>
                        ) : (
                            <>{displayValue} <span className="text-yellow-300">Matchmaking</span></>
                        )}
                    </h1>
                    <p className="text-xl md:text-2xl opacity-90 max-w-2xl mx-auto mb-8 font-light">
                        Intentional, privacy-first connections with verified singles in {displayValue}.<br />
                        <span className="font-semibold">Zero Telemarketers • Free Mutual Chat • Women VIP Free</span>
                    </p>

                    <div className="flex flex-col md:flex-row gap-4 justify-center items-center">
                        <Link href="/register?new=true">
                            <Button className="h-14 px-8 text-lg bg-white text-indigo-600 hover:bg-gray-100 font-bold rounded-full shadow-lg transition-transform hover:scale-105">
                                Create Free Profile
                            </Button>
                        </Link>
                        {slug === 'hyderabad' && (
                            <Link href="/find-compatible-partner-hyderabad" className="text-sm font-bold text-white underline underline-offset-4 hover:text-yellow-200">
                                Read Full Hyderabad Partner Guide →
                            </Link>
                        )}

                        {/* Viral Share Button */}
                        <ShareButton
                            title={`Meet compatible singles in ${displayValue}`}
                            text={`Check out compatibility-first profiles in ${displayValue} on LifePartner AI!`}
                            url={`https://www.lifepartnerai.in/dating/${category}/${slug}?utm_source=share&utm_medium=social&utm_campaign=dating_seo`}
                        />
                    </div>
                </div>
            </div>

            {/* 2. Stats / Trust Bar */}
            <div className="bg-white dark:bg-gray-900 shadow-sm py-8 px-6 border-b border-gray-100 dark:border-gray-800">
                <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8 text-center text-gray-700 dark:text-gray-300">
                    <div className="p-4 rounded-xl hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors">
                        <div className="text-3xl font-bold text-indigo-600 dark:text-indigo-400 mb-1">OTP</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Email Verification</div>
                    </div>
                    <div className="p-4 rounded-xl hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors">
                        <div className="text-3xl font-bold text-indigo-600 dark:text-indigo-400 mb-1">Free</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Mutual Chat &amp; Women VIP</div>
                    </div>
                    <div className="p-4 rounded-xl hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors">
                        <div className="text-3xl font-bold text-indigo-600 dark:text-indigo-400 mb-1">Blurred</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Photo Privacy Lock</div>
                    </div>
                    <div className="p-4 rounded-xl hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors">
                        <div className="text-3xl font-bold text-indigo-600 dark:text-indigo-400 mb-1">AI</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Values Matching</div>
                    </div>
                </div>
            </div>

            {/* 3. Preview Profiles Grid */}
            <div className="max-w-7xl mx-auto px-6 py-16">
                <div className="flex flex-col md:flex-row items-center justify-between mb-8 gap-4">
                    <h2 className="text-3xl font-bold text-gray-900 dark:text-white text-center md:text-left">
                        Latest Singles from {displayValue}
                    </h2>
                    <Link href="/register" className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">
                        View All Nearby Matches &rarr;
                    </Link>
                </div>

                {matches.length > 0 ? (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
                        {matches.map((m: any) => (
                            <div key={m.id} className="bg-white dark:bg-gray-900 rounded-2xl shadow-md overflow-hidden hover:shadow-xl transition-all group relative border border-gray-100 dark:border-gray-800">
                                <div className="aspect-[4/5] bg-gray-200 dark:bg-gray-800 relative overflow-hidden">
                                    {/* Blurred Image Effect */}
                                    <img
                                        src={m.isBlurred ? '/avatar-fallback.svg' : (m.photoUrl || '/avatar-fallback.svg')}
                                        alt={`${m.role || 'Single'} in ${displayValue}`}
                                        className={`w-full h-full object-cover ${m.isBlurred ? 'blur-xl scale-110 opacity-80' : 'blur-[2px] opacity-90'} group-hover:scale-105 transition-transform duration-500`}
                                    />
                                    {/* Register Overlay */}
                                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity p-4 text-center">
                                        <p className="text-white font-bold mb-2 text-sm">Login to view photo</p>
                                        <Link href="/register" className="w-full">
                                            <span className="block w-full bg-indigo-600 text-white px-4 py-2 rounded-full font-bold text-sm shadow-md hover:bg-indigo-700 transition-colors">
                                                View Profile
                                            </span>
                                        </Link>
                                    </div>
                                    <div className="absolute top-2 right-2 bg-yellow-400 text-black text-[10px] font-bold px-2 py-1 rounded shadow-sm">
                                        NEW
                                    </div>
                                </div>
                                <div className="p-3 sm:p-4">
                                    <div className="flex items-center gap-2 mb-1">
                                        <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white truncate">{m.name.split(' ')[0]}</h3>
                                        <div className="w-2 h-2 rounded-full bg-green-500 shrink-0" title="Active recently"></div>
                                    </div>
                                    <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-2 truncate">{m.age} Yrs • {m.role || "Single"}</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-300 flex items-center gap-1 font-medium bg-gray-50 dark:bg-gray-800 px-2 py-1 rounded-md mb-2 truncate">
                                        📍 {m.location || displayValue}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="text-center py-20 bg-white dark:bg-gray-900 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-700 px-4">
                        <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-950/50 rounded-full flex items-center justify-center mx-auto mb-4">
                            <span className="text-3xl">❤️</span>
                        </div>
                        <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-2">Be the first to join from {displayValue}!</h3>
                        <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-sm mx-auto">Our dating community is expanding here. Create your profile now to stand out at the top.</p>
                        <Link href="/register">
                            <Button size="lg" className="bg-indigo-600 hover:bg-indigo-700">Create Profile Now</Button>
                        </Link>
                    </div>
                )}
            </div>

            {/* 4. SEO Content (Dynamic Text) */}
            <div className="bg-white dark:bg-gray-900 py-16 border-t border-gray-100 dark:border-gray-800">
                <div className="max-w-4xl mx-auto px-6 text-gray-600 dark:text-gray-300 space-y-8 leading-relaxed">
                    <div>
                        <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Why choose privacy-first matchmaking in {displayValue}?</h3>
                        <p>
                            Meeting someone serious in <strong>{displayValue}</strong> works better when intentions are clear from day one.
                            LifePartner AI offers free registration, free mutual-match chat, and complimentary Queen VIP perks for women (after a quick photo &amp; selfie check) while keeping personal phone numbers hidden from public view.
                        </p>
                    </div>

                    <div className="grid md:grid-cols-2 gap-8">
                        <div>
                            <h4 className="font-bold text-gray-900 dark:text-white mb-2">💬 Values &amp; Mutual Consent Chat</h4>
                            <p className="text-sm">Stop enduring awkward swipe small-talk. Connect with verified locals on shared values, career ambitions, and communication compatibility.</p>
                        </div>
                        <div>
                            <h4 className="font-bold text-gray-900 dark:text-white mb-2">🛡️ Safety Shields &amp; Optional Selfie Check</h4>
                            <p className="text-sm">Women control blur-until-accept photo privacy by default, incoming messages pass automated harassment filtering, and in-app video calls let you verify rapport before meeting.</p>
                        </div>
                    </div>

                    <div className="pt-2 flex flex-wrap gap-2 text-xs font-bold">
                        <Link href="/for-women?utm_source=seo_dating&utm_medium=internal" className="px-3.5 py-2 rounded-full bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/60 hover:bg-pink-100 dark:hover:bg-pink-950/60 transition-colors">
                            Women Free Lifetime VIP &amp; Safety →
                        </Link>
                        <Link href="/serious-relationship-platform-india" className="px-3.5 py-2 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 transition-colors">
                            Serious Relationships in India →
                        </Link>
                        <Link href="/find-a-life-partner-online" className="px-3.5 py-2 rounded-full bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-200 border border-slate-200 dark:border-gray-700 hover:bg-slate-200 dark:hover:bg-gray-700 transition-colors">
                            Find a Life Partner Guide →
                        </Link>
                        <Link href="/ai-compatibility-matching" className="px-3.5 py-2 rounded-full bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-200 border border-slate-200 dark:border-gray-700 hover:bg-slate-200 dark:hover:bg-gray-700 transition-colors">
                            AI Compatibility Matching →
                        </Link>
                    </div>
                </div>
            </div>

            {/* 5. Footer CTA */}
            <div className="bg-gray-900 text-white py-20 text-center px-6">
                <h3 className="text-3xl md:text-4xl font-bold mb-6">Meet Compatible Matches in {displayValue}</h3>
                <p className="text-gray-400 mb-8 max-w-xl mx-auto text-lg">
                    Free registration and mutual-match chat with women-first privacy controls built in.
                </p>
                <Link href="/register?new=true">
                    <Button size="lg" className="bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 h-16 px-12 rounded-full text-xl shadow-2xl shadow-indigo-500/20 transition-all hover:scale-105">
                        Join for Free
                    </Button>
                </Link>
                <p className="mt-6 text-xs text-gray-500">
                    Privacy-First Controls • Zero Telemarketer Spam • Intentional Matchmaking
                </p>
            </div>
        </div>
    );
}
