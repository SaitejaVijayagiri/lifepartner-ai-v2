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
    const isCurated = isCuratedIndexableSlug('matrimony', category, slug);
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
        ? `${displayValue} Free Matrimony & Verified Matchmaking | LifePartner AI`
        : category === 'intent'
        ? `${displayValue} | #1 Free Matrimony Without Payment | LifePartner AI`
        : `${displayValue} Free Matrimony Profiles & Direct Chat | LifePartner AI`;

    const description = `Find verified ${displayValue} brides, grooms & serious singles on India's #1 free matrimony app. Free mutual-match chat, free 36-Guna Kundali Milan, blurred-photo privacy, Queen VIP for women, and zero telemarketer spam.`;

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
            canonical: `https://www.lifepartnerai.in/matrimony/${category}/${slug}`,
        }
    };
}

// 2. SERVER COMPONENT (Async Page)
export default async function SEOPage({ params }: PageProps) {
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
        console.error("SEO Page Fetch Error", e);
    }

    // 3. JSON-LD SCHEMAS (CollectionPage + BreadcrumbList + FAQPage)
    const collectionLd = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": `${displayValue} Free Matrimony Profiles`,
        "description": `Browse verified, privacy-protected ${displayValue} matrimony profiles with 100% free mutual-match chat.`,
        "url": `https://www.lifepartnerai.in/matrimony/${category}/${slug}`,
        "numberOfItems": matches.length,
        "itemListElement": matches.map((m: any, index: number) => ({
            "@type": "ListItem",
            "position": index + 1,
            "item": {
                "@type": "Person",
                "name": m.name,
                "url": `https://www.lifepartnerai.in/register`
            }
        }))
    };

    const faqItems = [
        {
            question: `Is ${displayValue} Matrimony free on LifePartner AI?`,
            answer: `Yes. Creating a ${displayValue} profile, checking AI compatibility and 36-Guna Kundali scores, and messaging mutual matches inside the app are 100% free without forced broker or subscription paywalls.`
        },
        {
            question: `How does photo & phone privacy work for ${displayValue} brides and grooms?`,
            answer: `Users can keep profile photos blurred until an interest is accepted, generate read-only Family Biodata links, and message via masked chat without exposing personal phone digits.`
        },
        {
            question: `Are telemarketer or spam broker calls blocked?`,
            answer: `Yes. LifePartner AI never sells contact numbers to third-party call centers, and our AI Anti-Creep Shield filters harassment and scam solicitation automatically.`
        }
    ];

    const faqLd = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": faqItems.map((f) => ({
            "@type": "Question",
            "name": f.question,
            "acceptedAnswer": {
                "@type": "Answer",
                "text": f.answer
            }
        }))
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
                "name": "Matrimony",
                "item": "https://www.lifepartnerai.in/matrimony"
            },
            {
                "@type": "ListItem",
                "position": 3,
                "name": displayCategory,
                "item": `https://www.lifepartnerai.in/matrimony/${category}`
            },
            {
                "@type": "ListItem",
                "position": 4,
                "name": displayValue,
                "item": `https://www.lifepartnerai.in/matrimony/${category}/${slug}`
            }
        ]
    };

    return (
        <div className="min-h-[100dvh] bg-slate-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
            {/* Inject Structured Data Schemas */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionLd).replace(/</g, '\\u003c') }}
            />
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, '\\u003c') }}
            />
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd).replace(/</g, '\\u003c') }}
            />

            {/* 1. Hero Section */}
            <div className="bg-gradient-to-r from-rose-600 to-pink-600 text-white pt-24 pb-16 px-6 text-center relative overflow-hidden">
                {/* Background Pattern */}
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10"></div>

                <div className="relative z-10">
                    <h1 className="text-4xl md:text-6xl font-extrabold mb-6 shadow-sm">
                        {displayCategory === 'Location' ? (
                            <>Matrimony in <span className="text-yellow-300">{displayValue}</span></>
                        ) : (
                            <>{displayValue} <span className="text-yellow-300">Matrimony</span></>
                        )}
                    </h1>
                    <p className="text-xl md:text-2xl opacity-90 max-w-2xl mx-auto mb-8 font-light">
                        Privacy-first AI matchmaking to find your life partner in {displayValue}.<br />
                        <span className="font-semibold">Zero Brokers • Free Mutual Chat • Women VIP Free</span>
                    </p>

                    <div className="flex flex-col md:flex-row gap-4 justify-center items-center">
                        <Link href="/register?new=true">
                            <Button className="h-14 px-8 text-lg bg-white text-rose-600 hover:bg-gray-100 font-bold rounded-full shadow-lg transition-transform hover:scale-105">
                                Create Free Profile
                            </Button>
                        </Link>
                        {slug.toLowerCase() === 'hyderabad' && (
                            <Link href="/find-compatible-partner-hyderabad" className="text-sm font-bold text-white underline underline-offset-4 hover:text-yellow-200">
                                Read Full Hyderabad Matchmaking Guide →
                            </Link>
                        )}

                        {/* Viral Share Button */}
                        <ShareButton
                            title={`Find matches in ${displayValue}`}
                            text={`Check out matches in ${displayValue} on LifePartner AI!`}
                            url={`https://www.lifepartnerai.in/matrimony/${category}/${slug}?utm_source=share&utm_medium=social&utm_campaign=matrimony_seo`}
                        />
                    </div>
                </div>
            </div>

            {/* 2. Stats / Trust Bar */}
            <div className="bg-white dark:bg-gray-900 shadow-sm py-8 px-6 border-b border-gray-100 dark:border-gray-800">
                <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8 text-center text-gray-700 dark:text-gray-300">
                    <div className="p-4 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors">
                        <div className="text-3xl font-bold text-rose-600 dark:text-rose-400 mb-1">OTP</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Verified Accounts</div>
                    </div>
                    <div className="p-4 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors">
                        <div className="text-3xl font-bold text-rose-600 dark:text-rose-400 mb-1">Free</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Mutual Chat &amp; Women VIP</div>
                    </div>
                    <div className="p-4 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors">
                        <div className="text-3xl font-bold text-rose-600 dark:text-rose-400 mb-1">Blurred</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Photo Privacy Shield</div>
                    </div>
                    <div className="p-4 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors">
                        <div className="text-3xl font-bold text-rose-600 dark:text-rose-400 mb-1">AI</div>
                        <div className="text-sm uppercase tracking-wide font-semibold">Values Compatibility</div>
                    </div>
                </div>
            </div>

            {/* 3. Preview Profiles Grid */}
            <div className="max-w-7xl mx-auto px-6 py-16">
                <div className="flex flex-col md:flex-row items-center justify-between mb-8 gap-4">
                    <h2 className="text-3xl font-bold text-gray-900 dark:text-white text-center md:text-left">
                        Latest Profiles from {displayValue}
                    </h2>
                    <Link href="/register" className="text-rose-600 dark:text-rose-400 font-bold hover:underline">
                        View All Matches &rarr;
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
                                        alt={`${m.role} in ${displayValue}`}
                                        className={`w-full h-full object-cover ${m.isBlurred ? 'blur-xl scale-110 opacity-80' : 'blur-[2px] opacity-90'} group-hover:scale-105 transition-transform duration-500`}
                                    />
                                    {/* Register Overlay */}
                                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity p-4 text-center">
                                        <p className="text-white font-bold mb-2 text-sm">Login to view photo</p>
                                        <Link href="/register" className="w-full">
                                            <span className="block w-full bg-rose-600 text-white px-4 py-2 rounded-full font-bold text-sm shadow-md hover:bg-rose-700 transition-colors">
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
                                    <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-2 truncate">{m.age} Yrs • {m.role || "Member"}</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-300 flex items-center gap-1 font-medium bg-gray-50 dark:bg-gray-800 px-2 py-1 rounded-md mb-2 truncate">
                                        📍 {m.location || displayValue}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="text-center py-20 bg-white dark:bg-gray-900 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-700 px-4">
                        <div className="w-20 h-20 bg-rose-50 dark:bg-rose-950/50 rounded-full flex items-center justify-center mx-auto mb-4">
                            <span className="text-3xl">🚀</span>
                        </div>
                        <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-2">Be the first from {displayValue}!</h3>
                        <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-sm mx-auto">This community is just starting. Create your profile now and get featured at the top.</p>
                        <Link href="/register">
                            <Button size="lg" className="bg-rose-600 hover:bg-rose-700">Create Profile Now</Button>
                        </Link>
                    </div>
                )}
            </div>

            {/* 4. SEO Content (Dynamic Text) */}
            <div className="bg-white dark:bg-gray-900 py-16 border-t border-gray-100 dark:border-gray-800">
                <div className="max-w-4xl mx-auto px-6 text-gray-600 dark:text-gray-300 space-y-8 leading-relaxed">
                    <div>
                        <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Why LifePartner AI is the best choice for {displayValue}?</h3>
                        <p>
                            Finding a life partner in <strong>{displayValue}</strong> has traditionally been difficult.
                            Brokers charge high fees, and other apps are full of fake profiles.
                            LifePartner AI changes this by offering a <strong>100% Free</strong>, Verification-first platform tailored for {displayCategory === 'Community' ? `the ${displayValue} community` : `people in ${displayValue}`}.
                        </p>
                    </div>

                    <div className="grid md:grid-cols-2 gap-8">
                        <div>
                            <h4 className="font-bold text-gray-900 dark:text-white mb-2">✨ AI-Powered Matching &amp; Free Kundali</h4>
                            <p className="text-sm">Our AI matches shared values, lifestyle, and career context across {displayValue} alongside free 36-Guna Vedic Kundali Milan—without broker commissions.</p>
                        </div>
                        <div>
                            <h4 className="font-bold text-gray-900 dark:text-white mb-2">🔒 Blurred Photos &amp; Zero Spam Calls</h4>
                            <p className="text-sm">Keep photos blurred until an interest is accepted, share read-only family biodata links, and chat inside the app with zero telemarketer phone leaks.</p>
                        </div>
                    </div>

                    {/* Visible FAQ matching FAQPage schema */}
                    <div className="pt-6 border-t border-gray-100 dark:border-gray-800 space-y-4">
                        <h3 className="text-xl font-bold text-gray-900 dark:text-white">{displayValue} Free Matrimony FAQs</h3>
                        <div className="space-y-3">
                            {faqItems.map((faq) => (
                                <details key={faq.question} className="rounded-xl bg-slate-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 p-4">
                                    <summary className="font-bold text-gray-900 dark:text-white text-sm cursor-pointer">{faq.question}</summary>
                                    <p className="text-sm text-gray-600 dark:text-gray-300 mt-2">{faq.answer}</p>
                                </details>
                            ))}
                        </div>
                    </div>

                    {/* Women-First Safety & Free VIP Banner */}
                    <div className="rounded-2xl bg-gradient-to-r from-pink-50 via-rose-50 to-indigo-50 dark:from-pink-950/30 dark:via-rose-950/20 dark:to-indigo-950/30 border border-pink-200 dark:border-pink-800/60 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <p className="text-xs font-extrabold uppercase tracking-wider text-pink-700 dark:text-pink-400 mb-1">100% Free Lifetime Queen VIP</p>
                            <h4 className="text-lg font-bold text-gray-900 dark:text-white">Women in {displayValue}: Stay Private &amp; Spam-Free</h4>
                            <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">Blur photos until you accept, block unsolicited numbers with AI Shield, and message freely with zero paywalls.</p>
                        </div>
                        <Link href="/for-women?utm_source=seo_matrimony&utm_medium=internal" className="shrink-0 px-5 py-2.5 rounded-full bg-pink-600 hover:bg-pink-700 text-white text-sm font-bold shadow-sm transition-colors text-center">
                            Explore Safety &amp; Free VIP →
                        </Link>
                    </div>

                    {/* Internal Hub Cross-Links */}
                    <div className="pt-4 flex flex-wrap gap-2 text-xs font-bold">
                        <Link href="/free-matrimony" className="px-3.5 py-2 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors">
                            #1 Free Matrimony App
                        </Link>
                        <Link href="/kundli-matching" className="px-3.5 py-2 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors">
                            Free 36-Guna Kundali
                        </Link>
                        <Link href="/for-women?utm_source=seo_matrimony&utm_medium=hub_link" className="px-3.5 py-2 rounded-full bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/60 hover:bg-pink-100 dark:hover:bg-pink-950/60 transition-colors">
                            Women Free VIP
                        </Link>
                        <Link href={`/matrimony/${category}`} className="px-3.5 py-2 rounded-full bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-200 border border-slate-200 dark:border-gray-700 hover:bg-slate-200 dark:hover:bg-gray-700 transition-colors">
                            All {displayCategory} Matrimony →
                        </Link>
                    </div>
                </div>
            </div>

            {/* 5. Footer CTA */}
            <div className="bg-gray-900 text-white py-20 text-center px-6">
                <h3 className="text-3xl md:text-4xl font-bold mb-6">Start Your {displayValue} Love Story</h3>
                <p className="text-gray-400 mb-8 max-w-xl mx-auto text-lg">
                    Join thousands of happy individuals. No credit card required. No hidden fees.
                </p>
                <Link href="/register">
                    <Button size="lg" className="bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 h-16 px-12 rounded-full text-xl shadow-2xl shadow-rose-500/20 transition-all hover:scale-105">
                        Join for Free
                    </Button>
                </Link>
                <p className="mt-6 text-xs text-gray-500">
                    100% Privacy-First • Zero Telemarketer Spam • Family-Safe Matrimony
                </p>
            </div>
        </div>
    );
}
