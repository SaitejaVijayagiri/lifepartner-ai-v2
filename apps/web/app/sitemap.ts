import { MetadataRoute } from 'next';
import { BLOG_POSTS } from '@/lib/blog-data';
import {
    MATRIMONY_FEATURED_LOCATIONS,
    DATING_FEATURED_LOCATIONS,
    FEATURED_COMMUNITIES,
    FEATURED_PROFESSIONS,
    MATRIMONY_FEATURED_INTENTS,
    DATING_FEATURED_INTENTS,
} from '@/lib/seoDirectories';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = 'https://www.lifepartnerai.in';

    // Core high-trust matrimony, women-first, search-intent pillar, and regional landing pages
    const routes = [
        '',
        '/free-matrimony',
        '/kundli-matching',
        '/india',
        '/for-women',
        '/ai-matchmaking-platform',
        '/find-a-life-partner-online',
        '/serious-relationship-platform-india',
        '/ai-compatibility-matching',
        '/international-matrimony-platform',
        '/find-compatible-partner-hyderabad',
        '/matrimony',
        '/matrimony/location',
        '/matrimony/community',
        '/matrimony/profession',
        '/matrimony/intent',
        '/dating',
        '/dating/location',
        '/dating/intent',
        '/international-men',
        '/korean-dating',
        '/german-dating',
        '/download',
        '/japan',
        '/korea',
        '/singapore',
        '/thailand',
        '/malaysia',
        '/indonesia',
        '/russia',
        '/usa',
        '/philippines',
        '/uk',
        '/canada',
        '/australia',
        '/vietnam',
        '/brazil',
        '/germany',
        '/france',
        '/uae',
        '/about',
        '/pricing',
        '/contact',
        '/blog',
        '/register',
        '/community',
        '/safety',
        '/child-safety',
        '/guidelines',
        '/careers',
        '/refund-policy',
        '/privacy',
        '/terms',
    ].map((route) => ({
        url: `${baseUrl}${route}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: route === '' ? 1.0
            : route === '/free-matrimony' ? 0.98
            : [
                '/kundli-matching',
                '/for-women',
                '/ai-matchmaking-platform',
                '/find-a-life-partner-online',
                '/serious-relationship-platform-india',
                '/ai-compatibility-matching',
                '/international-matrimony-platform',
                '/find-compatible-partner-hyderabad',
                '/matrimony',
                '/india',
                '/usa',
                '/uk',
                '/canada',
                '/australia',
            ].includes(route) ? 0.95
            : ['/about', '/pricing', '/contact', '/privacy', '/terms', '/safety', '/guidelines', '/refund-policy', '/child-safety'].includes(route) ? 0.65
            : 0.8,
    }));

    // Dynamic Blog Posts (merge static + backend daily SEO posts up to 500)
    const normalizeTitle = (title: string) =>
        String(title || '')
            .replace(/\s*\|\s*LifePartner AI$/i, '')
            .replace(/[^a-z0-9\u00C0-\uFFFF]+/gi, ' ')
            .trim()
            .toLowerCase();

    const isSubstantialPost = (content?: string) => {
        const plain = String(content || '').replace(/<[^>]+>/g, ' ').trim();
        const isCjk = /[\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]/.test(plain);
        const wc = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
        return isCjk ? plain.length >= 300 : wc >= 250;
    };

    let posts = BLOG_POSTS
        .filter(post => isSubstantialPost(post.content))
        .map(post => ({
            slug: post.slug,
            title: post.title,
            date: post.date
        }));

    try {
        const envUrl = process.env.NEXT_PUBLIC_API_URL;
        const apiUrl = (envUrl && !envUrl.includes('onrender.com')) ? envUrl : 'https://lifepartner-backend-295663053086.asia-south1.run.app';
        const res = await fetch(`${apiUrl}/blog?limit=500&minWords=250`, {
            next: { revalidate: 3600 },
            signal: AbortSignal.timeout(5000)
        });
        if (res.ok) {
            const data = await res.json();
            if (data.posts && data.posts.length > 0) {
                const uniquePostsMap = new Map<string, { slug: string; title: string; date: string }>();
                const seenTitles = new Set<string>();
                // Prefer live API posts first, then fill unique static slugs/titles
                for (const p of data.posts) {
                    const slugKey = String(p.slug || '').trim().toLowerCase();
                    const titleKey = normalizeTitle(p.title || '');
                    if (!slugKey || uniquePostsMap.has(slugKey) || (titleKey && seenTitles.has(titleKey))) continue;
                    uniquePostsMap.set(slugKey, {
                        slug: p.slug,
                        title: p.title || p.slug,
                        date: p.created_at || new Date().toISOString()
                    });
                    if (titleKey) seenTitles.add(titleKey);
                }
                for (const p of posts) {
                    const slugKey = String(p.slug || '').trim().toLowerCase();
                    const titleKey = normalizeTitle(p.title || '');
                    if (!slugKey || uniquePostsMap.has(slugKey) || (titleKey && seenTitles.has(titleKey))) continue;
                    uniquePostsMap.set(slugKey, p);
                    if (titleKey) seenTitles.add(titleKey);
                }
                posts = Array.from(uniquePostsMap.values());
            }
        }
    } catch {
        console.warn("[Sitemap] Using static blog data for sitemap generation (backend unreachable during build).");
    }

    const blogRoutes = posts.map((post) => ({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: new Date(post.date),
        changeFrequency: 'weekly' as const,
        priority: 0.9,
    }));

    // --- Curated High-Intent Programmatic Routes (Avoid Crawl-Budget Waste on Empty Shells) ---
    const cityRoutes = MATRIMONY_FEATURED_LOCATIONS.map(loc => ({
        url: `${baseUrl}/matrimony/location/${loc.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.85,
    }));

    const communityRoutes = FEATURED_COMMUNITIES.map(comm => ({
        url: `${baseUrl}/matrimony/community/${comm.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
    }));

    const professionRoutes = FEATURED_PROFESSIONS.map(prof => ({
        url: `${baseUrl}/matrimony/profession/${prof.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
    }));

    const intentMatrimonyRoutes = MATRIMONY_FEATURED_INTENTS.map(intent => ({
        url: `${baseUrl}/matrimony/intent/${intent.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.85,
    }));

    const cityDatingRoutes = DATING_FEATURED_LOCATIONS.map(loc => ({
        url: `${baseUrl}/dating/location/${loc.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.75,
    }));

    const intentDatingRoutes = DATING_FEATURED_INTENTS.map(intent => ({
        url: `${baseUrl}/dating/intent/${intent.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
    }));

    return [
        ...routes,
        ...blogRoutes,
        ...cityRoutes,
        ...communityRoutes,
        ...professionRoutes,
        ...intentMatrimonyRoutes,
        ...cityDatingRoutes,
        ...intentDatingRoutes,
    ];
}
