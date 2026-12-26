import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_IMAGE_HOSTS = new Set([
    'pub-3b58a918534743dbadb291e05279a459.r2.dev',
    'media.lifepartnerai.in',
]);

const ALLOWED_RASTER_MIME_TYPES = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

function parseAllowedUrl(raw: string | null): URL | null {
    if (!raw) return null;
    try {
        const parsed = new URL(raw.trim());
        if (parsed.protocol !== 'https:') return null;
        if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
        if (parsed.pathname.includes('..')) return null;
        if (!parsed.pathname || parsed.pathname === '/') return null;
        return parsed;
    } catch {
        return null;
    }
}

/**
 * Same-origin cached proxy strictly allowlisted to our public Cloudflare R2 image host.
 * Recovers client photo loads when mobile/regional ISPs throttle or block *.r2.dev directly.
 */
export async function GET(req: NextRequest) {
    const targetUrl = parseAllowedUrl(req.nextUrl.searchParams.get('url'));
    if (!targetUrl) {
        return NextResponse.json({ error: 'Invalid or disallowed image URL' }, { status: 400 });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
        const upstream = await fetch(targetUrl.toString(), {
            method: 'GET',
            redirect: 'manual',
            headers: {
                Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
            },
            signal: controller.signal,
            next: { revalidate: 86400 },
        });

        if (upstream.status >= 300 && upstream.status < 400) {
            return NextResponse.json({ error: 'Redirects are not allowed' }, { status: 400 });
        }

        if (!upstream.ok) {
            return NextResponse.json({ error: 'Image unavailable' }, { status: upstream.status });
        }

        const rawContentType = (upstream.headers.get('content-type') || '').toLowerCase();
        const mimeOnly = rawContentType.split(';')[0].trim();
        if (!ALLOWED_RASTER_MIME_TYPES.has(mimeOnly)) {
            return NextResponse.json({ error: 'Unsupported image MIME type' }, { status: 415 });
        }

        const contentLength = Number(upstream.headers.get('content-length') || 0);
        if (contentLength > MAX_IMAGE_BYTES) {
            return NextResponse.json({ error: 'Image exceeds maximum allowed size' }, { status: 413 });
        }

        const buffer = await upstream.arrayBuffer();
        if (buffer.byteLength > MAX_IMAGE_BYTES) {
            return NextResponse.json({ error: 'Image exceeds maximum allowed size' }, { status: 413 });
        }

        return new NextResponse(buffer, {
            status: 200,
            headers: {
                'Content-Type': mimeOnly,
                'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'; sandbox",
            },
        });
    } catch {
        return NextResponse.json({ error: 'Image proxy timeout' }, { status: 504 });
    } finally {
        clearTimeout(timer);
    }
}
