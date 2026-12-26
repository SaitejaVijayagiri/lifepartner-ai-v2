import { NextRequest, NextResponse } from 'next/server';
import { PRODUCTION_BACKEND_URL } from '@/lib/config';

export const dynamic = 'force-dynamic';

const SESSION_COOKIE_NAME = 'lp_web_token';
const SESSION_MAX_AGE_SECONDS = 365 * 24 * 60 * 60; // 1 year, matches backend 365d JWT

const NO_STORE_HEADERS = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
};

function getBackendBaseUrl(): string {
    const envUrl = process.env.NEXT_PUBLIC_API_URL || process.env.BACKEND_URL;
    if (envUrl && !envUrl.includes('onrender.com')) {
        return envUrl.replace(/\/$/, '');
    }
    return PRODUCTION_BACKEND_URL;
}

function shouldUseSecureCookie(req: NextRequest): boolean {
    const host = (req.headers.get('host') || '').toLowerCase();
    if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
        return false;
    }
    const proto = (req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '')).toLowerCase();
    return proto === 'https' || process.env.NODE_ENV === 'production';
}

function setSessionCookie(res: NextResponse, req: NextRequest, token: string): void {
    res.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: token,
        httpOnly: true,
        secure: shouldUseSecureCookie(req),
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_MAX_AGE_SECONDS,
    });
}

function clearSessionCookie(res: NextResponse, req: NextRequest): void {
    res.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: '',
        httpOnly: true,
        secure: shouldUseSecureCookie(req),
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
    });
}

function extractUserId(data: any): string | null {
    const id = data?.userId || data?.id || data?.user?.id || data?.user?.userId || data?.profile?.id;
    return typeof id === 'string' && id.trim() ? id.trim() : null;
}

function normalizeToken(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
    return trimmed;
}

/**
 * Restore and refresh the first-party HttpOnly WebView/browser session cookie.
 * Works inside Android WebView even when third-party cookies to Cloud Run are blocked.
 */
export async function GET(req: NextRequest) {
    const cookieToken = normalizeToken(req.cookies.get(SESSION_COOKIE_NAME)?.value);
    if (!cookieToken) {
        return NextResponse.json(
            { authenticated: false, token: null, userId: null },
            { status: 200, headers: NO_STORE_HEADERS }
        );
    }

    const backendUrl = getBackendBaseUrl();
    try {
        const refreshRes = await fetch(`${backendUrl}/auth/token`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${cookieToken}`,
                Cookie: `token=${cookieToken}`,
            },
            cache: 'no-store',
            signal: AbortSignal.timeout(8000),
        });

        if (refreshRes.status === 401 || refreshRes.status === 403 || refreshRes.status === 404) {
            const res = NextResponse.json(
                { authenticated: false, token: null, userId: null },
                { status: 401, headers: NO_STORE_HEADERS }
            );
            clearSessionCookie(res, req);
            return res;
        }

        if (!refreshRes.ok) {
            return NextResponse.json(
                { authenticated: false, token: null, userId: null, transientError: true },
                { status: 503, headers: NO_STORE_HEADERS }
            );
        }

        const refreshData = await refreshRes.json().catch(() => null);
        const nextToken = normalizeToken(refreshData?.token) || cookieToken;
        let userId = extractUserId(refreshData);
        let user = refreshData?.user || null;

        if (!userId) {
            const profileRes = await fetch(`${backendUrl}/profile/me`, {
                method: 'GET',
                headers: { Authorization: `Bearer ${nextToken}` },
                cache: 'no-store',
                signal: AbortSignal.timeout(8000),
            });
            if (profileRes.ok) {
                const profileData = await profileRes.json().catch(() => null);
                userId = extractUserId(profileData);
                if (!user && profileData) user = profileData;
            }
        }

        const res = NextResponse.json(
            {
                authenticated: true,
                token: nextToken,
                userId,
                user,
            },
            { status: 200, headers: NO_STORE_HEADERS }
        );
        setSessionCookie(res, req, nextToken);
        return res;
    } catch {
        return NextResponse.json(
            { authenticated: false, token: null, userId: null, transientError: true },
            { status: 503, headers: NO_STORE_HEADERS }
        );
    }
}

/**
 * Verify a backend JWT against /profile/me and store it in a same-origin HttpOnly cookie.
 */
export async function POST(req: NextRequest) {
    let token: string | null = null;

    const authHeader = req.headers.get('authorization') || '';
    if (authHeader.toLowerCase().startsWith('bearer ')) {
        token = normalizeToken(authHeader.slice(7));
    }

    if (!token) {
        const body = await req.json().catch(() => null);
        token = normalizeToken(body?.token);
    }

    if (!token) {
        return NextResponse.json(
            { authenticated: false, error: 'Missing authentication token' },
            { status: 401, headers: NO_STORE_HEADERS }
        );
    }

    const backendUrl = getBackendBaseUrl();
    try {
        const verifyRes = await fetch(`${backendUrl}/profile/me`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(8000),
        });

        if (verifyRes.status === 401 || verifyRes.status === 403 || verifyRes.status === 404) {
            const res = NextResponse.json(
                { authenticated: false, error: 'Invalid or expired token' },
                { status: 401, headers: NO_STORE_HEADERS }
            );
            clearSessionCookie(res, req);
            return res;
        }

        if (!verifyRes.ok) {
            return NextResponse.json(
                { authenticated: false, error: 'Session verification unavailable' },
                { status: 502, headers: NO_STORE_HEADERS }
            );
        }

        const profileData = await verifyRes.json().catch(() => null);
        const userId = extractUserId(profileData);
        if (!userId) {
            return NextResponse.json(
                { authenticated: false, error: 'Invalid user profile response' },
                { status: 401, headers: NO_STORE_HEADERS }
            );
        }

        const res = NextResponse.json(
            { authenticated: true, userId },
            { status: 200, headers: NO_STORE_HEADERS }
        );
        setSessionCookie(res, req, token);
        return res;
    } catch {
        return NextResponse.json(
            { authenticated: false, error: 'Session verification timed out' },
            { status: 502, headers: NO_STORE_HEADERS }
        );
    }
}

/**
 * Clear the first-party HttpOnly WebView/browser session cookie on explicit logout.
 */
export async function DELETE(req: NextRequest) {
    const res = NextResponse.json(
        { authenticated: false },
        { status: 200, headers: NO_STORE_HEADERS }
    );
    clearSessionCookie(res, req);
    return res;
}
