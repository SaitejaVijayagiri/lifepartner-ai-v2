import { NextRequest, NextResponse } from 'next/server';

/**
 * Edge-side middleware:
 * 1. Canonicalizes apex `lifepartnerai.in` traffic to `www.lifepartnerai.in` (308),
 *    while letting `/.well-known/assetlinks.json`, `/app-ads.txt`, and `/ads.txt` serve 200 directly
 *    (required for Android App Links, AdMob, and AdSense verification without redirects).
 * 2. Rewrites `/` to `/native-app` for native Android/Capacitor/PWA standalone launches.
 */
export function middleware(req: NextRequest) {
    const host = (req.headers.get('host') || '').toLowerCase().split(':')[0];
    const { pathname, search } = req.nextUrl;

    if (host === 'lifepartnerai.in') {
        return NextResponse.redirect(`https://www.lifepartnerai.in${pathname}${search}`, 308);
    }

    if (pathname === '/') {
        const appParam = req.nextUrl.searchParams.get('app');
        const modeParam = req.nextUrl.searchParams.get('mode');
        const ua = req.headers.get('user-agent') || '';

        const isNativeRequest =
            appParam === 'native' ||
            modeParam === 'standalone' ||
            /LifePartnerApp|Capacitor/i.test(ua);

        if (isNativeRequest) {
            return NextResponse.rewrite(new URL('/native-app', req.url));
        }
    }

    return NextResponse.next();
}

export const config = {
    matcher: ['/((?!\\.well-known/|app-ads\\.txt|ads\\.txt|_next/static|_next/image|favicon\\.ico).*)'],
};
