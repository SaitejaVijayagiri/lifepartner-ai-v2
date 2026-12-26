import { NextRequest, NextResponse } from 'next/server';
import { PRODUCTION_BACKEND_URL } from '@/lib/config';

const CRAWLER_UA_REGEX = /\b(googlebot|bingbot|yandexbot|duckduckbot|baiduspider|slurp|semrushbot|ahrefsbot|mj12bot|petalbot|bytespider|applebot|facebookexternalhit|twitterbot|linkedinbot|whatsapp|pinterestbot|lighthouse|uptimerobot|pingdom|headlesschrome|crawler|spider)\b/i;

export async function POST(req: NextRequest) {
    try {
        const ua = req.headers.get('user-agent') || '';
        if (CRAWLER_UA_REGEX.test(ua)) {
            return NextResponse.json({ success: true, ignoredBot: true });
        }

        const rawBody = await req.text();
        if (!rawBody) {
            return NextResponse.json({ success: false, error: 'Empty payload' }, { status: 400 });
        }
        if (rawBody.length > 8192) {
            return NextResponse.json({ success: false, error: 'Payload too large' }, { status: 413 });
        }

        const rawApiUrl = process.env.NEXT_PUBLIC_API_URL;
        const apiUrl = (rawApiUrl && !rawApiUrl.includes('onrender.com'))
            ? rawApiUrl
            : PRODUCTION_BACKEND_URL;

        const forwardHeaders: Record<string, string> = {
            'Content-Type': 'application/json',
        };
        if (ua) forwardHeaders['user-agent'] = ua;
        const acceptLang = req.headers.get('accept-language');
        if (acceptLang) forwardHeaders['accept-language'] = acceptLang;

        const geoCountry =
            req.headers.get('x-vercel-ip-country') ||
            req.headers.get('cf-ipcountry') ||
            req.headers.get('x-country-code');
        if (geoCountry && /^[A-Za-z]{2}$/.test(geoCountry.trim()) && geoCountry.trim().toUpperCase() !== 'XX') {
            forwardHeaders['x-vercel-ip-country'] = geoCountry.trim().toUpperCase();
        }

        const upstream = await fetch(`${apiUrl}/analytics/pageview`, {
            method: 'POST',
            headers: forwardHeaders,
            body: rawBody,
            signal: AbortSignal.timeout(4000),
        });

        const data = await upstream.json().catch(() => ({ success: upstream.ok }));
        return NextResponse.json(data, { status: upstream.ok ? 200 : upstream.status });
    } catch {
        return NextResponse.json({ success: false, error: 'Analytics forwarding unavailable' }, { status: 502 });
    }
}
