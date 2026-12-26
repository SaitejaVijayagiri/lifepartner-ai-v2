import express from 'express';
import { prisma } from '../prisma';

const router = express.Router();

const normalizeBlogTitle = (title: string) =>
    String(title || '')
        .replace(/\s*\|\s*LifePartner AI$/i, '')
        .replace(/[^a-z0-9\u00C0-\uFFFF]+/gi, ' ')
        .trim()
        .toLowerCase();

// Get list of blog posts (Paginated & deduplicated by slug/title)
router.get('/', async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page as string) || 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 10, 1), 500);
        const minWords = Math.max(0, Math.min(2000, parseInt(req.query.minWords as string) || 0));
        const skip = (page - 1) * limit;

        const allPosts = await prisma.blog_posts.findMany({
            select: {
                id: true,
                slug: true,
                title: true,
                excerpt: true,
                keywords: true,
                created_at: true,
                ...(minWords > 0 ? { content: true } : {}),
            },
            orderBy: {
                created_at: 'desc'
            },
            take: Math.min(1000, Math.max(limit * 3, 250))
        });

        const seenSlugs = new Set<string>();
        const seenTitles = new Set<string>();
        const deduped = allPosts.filter((p: any) => {
            const slugKey = String(p.slug || '').trim().toLowerCase();
            const titleKey = normalizeBlogTitle(p.title);
            if (
                !slugKey ||
                /^modern-matrimony-matchmaking-guide-2026-\d+$/i.test(slugKey) ||
                seenSlugs.has(slugKey) ||
                (titleKey && seenTitles.has(titleKey))
            ) {
                return false;
            }
            if (minWords > 0) {
                const plain = String(p.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                const isCjk = /[\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]/.test(plain);
                const wc = plain ? plain.split(' ').filter(Boolean).length : 0;
                const isBoilerplate =
                    plain.includes('Choosing a life partner is one of the most meaningful decisions you will ever make, yet traditional platforms often force') ||
                    /^Introduction:\s*Understanding\s/i.test(plain) ||
                    slugKey === 'why-korean-men-love-international-dating-meet-korean-boys';
                if (isBoilerplate || (isCjk ? plain.length < 300 : wc < minWords)) {
                    return false;
                }
            }
            seenSlugs.add(slugKey);
            if (titleKey) seenTitles.add(titleKey);
            return true;
        });

        const posts = deduped.slice(skip, skip + limit).map(({ content: _omit, ...rest }: any) => rest);
        const total = deduped.length;

        res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
        res.json({
            posts,
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Error fetching blog posts:', error);
        res.status(500).json({ error: 'Failed to fetch blog posts' });
    }
});

// Get a single blog post by slug
router.get('/:slug', async (req, res) => {
    try {
        const { slug } = req.params;

        const post = await prisma.blog_posts.findUnique({
            where: { slug }
        });

        if (!post) {
            return res.status(404).json({ error: 'Blog post not found' });
        }

        res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
        res.json(post);
    } catch (error) {
        console.error(`Error fetching blog post ${req.params.slug}:`, error);
        res.status(500).json({ error: 'Failed to fetch blog post' });
    }
});

export default router;
