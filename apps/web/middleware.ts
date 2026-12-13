import { NextRequest, NextResponse } from 'next/server';

/**
 * Edge-side rewrite for native Android/Capacitor/PWA standalone launches so
 * normal web visitors on `/` benefit from full Vercel Edge CDN caching.
 */
export function middleware(req: NextRequest) {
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

    return NextResponse.next();
}

export const config = {
    matcher: ['/'],
};
