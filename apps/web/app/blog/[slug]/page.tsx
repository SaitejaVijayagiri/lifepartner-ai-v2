import React from 'react';
import { Metadata, ResolvingMetadata } from 'next';
import { notFound } from 'next/navigation';
import Navbar from '../../../components/Navbar';
import Footer from '../../../components/Footer';
import GoogleAdBanner from '../../../components/GoogleAdBanner';
import { BLOG_POSTS } from '../../../lib/blog-data';

interface BlogPost {
    id: string;
    slug: string;
    title: string;
    content: string;
    excerpt: string;
    meta_title: string;
    meta_description: string;
    keywords: string[];
    created_at: string;
}

import { PRODUCTION_BACKEND_URL } from '@/lib/config';

interface Props {
    params: { slug: string }
}

async function getPost(slug: string): Promise<BlogPost | null> {
    try {
        const rawApi = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL;
        const apiUrl = (rawApi && !rawApi.includes('onrender.com')) ? rawApi.replace('localhost', '127.0.0.1') : PRODUCTION_BACKEND_URL;
        const fetchUrl = `${apiUrl}/blog/${slug}`;

        const res = await fetch(fetchUrl, {
            next: { revalidate: 3600 }
        });

        if (res.ok) {
            const data = await res.json();
            if (data && data.title) return data;
        }
    } catch {
        // Fallback to static articles below
    }

    const staticPost = BLOG_POSTS.find(p => p.slug === slug);
    if (staticPost) {
        return {
            id: staticPost.slug,
            slug: staticPost.slug,
            title: staticPost.title,
            content: staticPost.content,
            excerpt: staticPost.excerpt,
            meta_title: staticPost.title,
            meta_description: staticPost.excerpt,
            keywords: [staticPost.category || 'Matrimony', 'LifePartner AI', 'Dating', 'Matchmaking'],
            created_at: staticPost.date || '2026-10-25'
        };
    }

    return null;
}

export async function generateMetadata(
    { params }: Props,
    parent: ResolvingMetadata
): Promise<Metadata> {
    const post = await getPost(params.slug);

    if (!post) {
        return { title: 'Post Not Found | LifePartner AI' };
    }

    const isDuplicateGuideSlug = /^modern-matrimony-matchmaking-guide-2026-\d+$/i.test(params.slug);
    const plainContent = (post.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const isCjkPost = /[\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]/.test(plainContent);
    const wordCount = plainContent ? plainContent.split(' ').filter(Boolean).length : 0;
    const isBoilerplateOrExcluded =
        params.slug === 'why-korean-men-love-international-dating-meet-korean-boys' ||
        plainContent.includes('Choosing a life partner is one of the most meaningful decisions you will ever make, yet traditional platforms often force') ||
        /^Introduction:\s*Understanding\s/i.test(plainContent);
    const isThinStub = isBoilerplateOrExcluded || (isCjkPost ? plainContent.length < 300 : wordCount < 250);
    const canonicalSlug = isDuplicateGuideSlug ? 'modern-matrimony-matchmaking-guide' : params.slug;
    const postTitle = post.meta_title || post.title;
    const postDesc = post.meta_description || post.excerpt;
    const postImage = (post as any).image || 'https://www.lifepartnerai.in/opengraph-image';
    const canonicalUrl = `https://www.lifepartnerai.in/blog/${canonicalSlug}`;

    return {
        title: postTitle,
        description: postDesc,
        keywords: post.keywords,
        robots: (isDuplicateGuideSlug || isThinStub) ? { index: false, follow: true } : undefined,
        openGraph: {
            title: postTitle,
            description: postDesc,
            url: canonicalUrl,
            type: 'article',
            publishedTime: post.created_at,
            images: [{ url: postImage, width: 1200, height: 630, alt: postTitle }],
        },
        twitter: {
            card: 'summary_large_image',
            title: postTitle,
            description: postDesc,
            images: [postImage],
        },
        alternates: {
            canonical: canonicalUrl,
        }
    };
}

export default async function BlogPostPage({ params }: Props) {
    const post = await getPost(params.slug);

    if (!post) {
        notFound();
    }

    const isDuplicateGuideSlug = /^modern-matrimony-matchmaking-guide-2026-\d+$/i.test(params.slug);
    const plainContent = (post.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const isCjkPost = /[\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]/.test(plainContent);
    const wordCount = plainContent ? plainContent.split(' ').filter(Boolean).length : 0;
    const isBoilerplateOrExcluded =
        params.slug === 'why-korean-men-love-international-dating-meet-korean-boys' ||
        plainContent.includes('Choosing a life partner is one of the most meaningful decisions you will ever make, yet traditional platforms often force') ||
        /^Introduction:\s*Understanding\s/i.test(plainContent);
    const isAdEligible = !isBoilerplateOrExcluded && (isCjkPost ? plainContent.length >= 800 : wordCount >= 400);
    const showAds = !isDuplicateGuideSlug && isAdEligible;

    const articleJsonLd = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "headline": post.title,
        "description": post.excerpt || post.meta_description,
        "image": (post as any).image || "https://www.lifepartnerai.in/og-image.jpg",
        "datePublished": post.created_at,
        "dateModified": post.created_at,
        "mainEntityOfPage": {
            "@type": "WebPage",
            "@id": `https://www.lifepartnerai.in/blog/${params.slug}`
        },
        "author": {
            "@type": "Organization",
            "name": "LifePartner AI Editorial",
            "url": "https://www.lifepartnerai.in"
        },
        "publisher": {
            "@type": "Organization",
            "name": "LifePartner AI",
            "logo": {
                "@type": "ImageObject",
                "url": "https://www.lifepartnerai.in/icon-512x512.png"
            }
        }
    };

    const breadcrumbJsonLd = {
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
                "name": "Blog & Guides",
                "item": "https://www.lifepartnerai.in/blog"
            },
            {
                "@type": "ListItem",
                "position": 3,
                "name": post.title,
                "item": `https://www.lifepartnerai.in/blog/${params.slug}`
            }
        ]
    };

    return (
        <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd).replace(/</g, '\\u003c') }}
            />
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
            />
            <Navbar />

            <main className="flex-grow max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 mt-16 w-full">
                <article className="bg-white dark:bg-gray-950 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
                    <div className="p-8 md:p-12">
                        <nav aria-label="Breadcrumb" className="mb-6 flex items-center justify-center gap-2 text-xs font-semibold text-gray-500 dark:text-gray-400">
                            <a href="/" className="hover:text-rose-600 transition-colors">Home</a>
                            <span>/</span>
                            <a href="/blog" className="hover:text-rose-600 transition-colors">Blog</a>
                            <span>/</span>
                            <span className="text-gray-800 dark:text-gray-200 truncate max-w-xs">{post.title}</span>
                        </nav>
                        <header className="mb-10 text-center border-b border-gray-100 dark:border-gray-800 pb-10">
                            <h1 className="text-3xl md:text-5xl font-extrabold text-gray-900 dark:text-gray-100 leading-tight mb-6">
                                {post.title}
                            </h1>
                            <div className="flex items-center justify-center text-sm text-gray-500 dark:text-gray-400 gap-4">
                                <time dateTime={post.created_at}>
                                    Published on {new Date(post.created_at).toLocaleDateString('en-US', {
                                        year: 'numeric',
                                        month: 'long',
                                        day: 'numeric'
                                    })}
                                </time>
                                <span>•</span>
                                <a href="/about" className="hover:underline font-medium text-indigo-600 dark:text-indigo-400">
                                    Reviewed by Saiteja Vijayagiri (Editorial Lead)
                                </a>
                            </div>
                        </header>

                        {showAds && (
                            <div className="my-10">
                                <GoogleAdBanner format="horizontal" />
                            </div>
                        )}

                        <div
                            className="prose prose-lg prose-rose dark:prose-invert mx-auto text-gray-700 dark:text-gray-300 
                            prose-headings:font-bold prose-headings:text-gray-900 dark:prose-headings:text-gray-100 
                            prose-a:text-rose-600 hover:prose-a:text-rose-500
                            prose-img:rounded-xl prose-img:shadow-sm"
                            dangerouslySetInnerHTML={{
                                __html: String(post.content || '')
                                    .replace(/<(script|style|iframe|object|embed|form|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
                                    .replace(/<(script|style|iframe|object|embed|form|meta|link|base)\b[^>]*\/?>/gi, '')
                                    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
                                    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2')
                            }}
                        />

                        <div className="mt-12 p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-pink-50 via-rose-50 to-indigo-50 dark:from-pink-950/30 dark:via-rose-950/20 dark:to-indigo-950/30 border border-pink-200 dark:border-pink-900/50 text-center">
                            <h3 className="text-xl font-extrabold text-gray-900 dark:text-white mb-2">
                                Safe, Privacy-First Matchmaking Built for Women
                            </h3>
                            <p className="text-sm text-gray-600 dark:text-gray-300 max-w-xl mx-auto mb-5">
                                Masked phone numbers, blur-until-accept photos, AI Anti-Creep Shield, and 100% free lifetime messaging for verified women.
                            </p>
                            <div className="flex flex-wrap justify-center gap-3">
                                <a
                                    href={`/register?new=true&utm_source=blog&utm_medium=article&utm_campaign=${encodeURIComponent(params.slug)}`}
                                    className="px-6 py-2.5 rounded-full bg-pink-600 hover:bg-pink-700 text-white text-sm font-bold shadow-sm transition-colors"
                                >
                                    Create Free Account →
                                </a>
                                <a
                                    href="/for-women"
                                    className="px-6 py-2.5 rounded-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 text-sm font-bold hover:border-pink-300 transition-colors"
                                >
                                    How We Protect Women
                                </a>
                            </div>
                        </div>

                        {showAds && (
                            <div className="mt-12 pt-8 border-t border-gray-100 dark:border-gray-800">
                                <GoogleAdBanner format="rectangle" />
                            </div>
                        )}
                    </div>
                </article>
            </main>

            <Footer />
        </div>
    );
}
