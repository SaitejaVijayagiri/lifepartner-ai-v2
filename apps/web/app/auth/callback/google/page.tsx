'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import axios from 'axios';
import { Notifications, isNativePlatform, getNativeBridge, cacheSessionBackup } from '@/lib/notifications';
import { growthTracker } from '@/lib/growthTracker';

async function persistAuthenticatedSession(data: { token: string; userId?: string; user?: any; isNewUser?: boolean; onboardingCompleted?: boolean }) {
    try {
        const prevUserId = localStorage.getItem('userId');
        const nextUserId = data.userId || data.user?.id;
        if (data.isNewUser || (prevUserId && nextUserId && prevUserId !== nextUserId)) {
            localStorage.removeItem('lifepartner_onboarding_data');
            localStorage.removeItem('lifepartner_onboarding_step');
            localStorage.removeItem('matches_cache_v2');
        }
    } catch (_) {}
    if (data.userId) localStorage.setItem('userId', data.userId);
    localStorage.setItem('token', data.token);
    if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
    }
    await cacheSessionBackup({
        token: data.token,
        userId: data.userId || data.user?.id,
        user: data.user,
        onboardingCompleted: data.onboardingCompleted,
    });
    const bridge = getNativeBridge();
    if (bridge) {
        if (typeof bridge.setAuthToken === 'function') bridge.setAuthToken(data.token);
        if (typeof bridge.loginUser === 'function' && (data.userId || data.user?.id)) {
            bridge.loginUser(data.userId || data.user.id);
        }
    }
    Notifications.init().catch(console.error);
}

function GoogleCallbackContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const exchangedRef = useRef(false);
    const [status, setStatus] = useState('Authenticating with Google...');
    const [hasError, setHasError] = useState(false);
    const [nativeDeepLink, setNativeDeepLink] = useState<string | null>(null);

    useEffect(() => {
        // 1. Native Chrome Custom Tab handoff via #native_token=...
        if (typeof window !== 'undefined' && window.location.hash.includes('native_token=')) {
            const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
            const nativeToken = hashParams.get('native_token');
            if (nativeToken) {
                const userId = hashParams.get('userId') || undefined;
                const rawNext = hashParams.get('next');
                const safeNext = rawNext === '/onboarding' ? '/onboarding' : '/dashboard';
                let parsedUser: any = undefined;
                const rawUser = hashParams.get('user');
                if (rawUser) {
                    try { parsedUser = JSON.parse(rawUser); } catch (_) {}
                }
                let cancelled = false;
                (async () => {
                    await persistAuthenticatedSession({
                        token: nativeToken,
                        userId,
                        user: parsedUser,
                        onboardingCompleted: safeNext !== '/onboarding',
                    });
                    if (!cancelled) {
                        setStatus('Success! Redirecting...');
                        router.replace(safeNext);
                    }
                })();
                return () => { cancelled = true; };
            }
        }

        const code = searchParams.get('code');
        if (!code) {
            setHasError(true);
            setStatus('No code received from Google. Please try signing in again.');
            return;
        }
        if (exchangedRef.current) return;
        exchangedRef.current = true;

        let redirectTimer: ReturnType<typeof setTimeout> | null = null;

        const exchangeCode = async () => {
            try {
                const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
                const envUrl = process.env.NEXT_PUBLIC_API_URL;
                const apiUrl = (envUrl && !envUrl.includes('onrender.com')) ? envUrl : (isLocal ? 'http://localhost:4000' : 'https://lifepartner-backend-295663053086.asia-south1.run.app');
                // Dynamic redirect URI to match what initiated the flow
                const redirect_uri = window.location.origin + '/auth/callback/google';

                let stateGender: string | undefined;
                let stateAge: string | undefined;
                let stateIntent: string | undefined;
                let stateCountry: string | undefined;
                let stateLookingFor: string | undefined;
                let stateReferralCode: string | undefined;
                let stateUtmSource: string | undefined;
                let stateUtmMedium: string | undefined;
                let stateReferrer: string | undefined;
                let initiatedFromNative = false;
                const rawState = searchParams.get('state');
                if (rawState) {
                    try {
                        // URLSearchParams already decodes once; calling decodeURIComponent first throws URIError
                        // if referrer/UTM values contain literal '%' sequences and silently drops stateGender.
                        let parsedState: any = null;
                        try {
                            parsedState = JSON.parse(rawState);
                        } catch {
                            parsedState = JSON.parse(decodeURIComponent(rawState));
                        }
                        if (parsedState?.gender && (parsedState.gender === 'Female' || parsedState.gender === 'Male')) {
                            stateGender = parsedState.gender;
                        }
                        if (parsedState?.age) stateAge = String(parsedState.age);
                        if (parsedState?.intent) stateIntent = String(parsedState.intent);
                        if (parsedState?.country) stateCountry = String(parsedState.country);
                        if (parsedState?.looking_for) stateLookingFor = String(parsedState.looking_for);
                        if (parsedState?.referralCode) stateReferralCode = String(parsedState.referralCode);
                        if (parsedState?.utm_source) stateUtmSource = String(parsedState.utm_source);
                        if (parsedState?.utm_medium) stateUtmMedium = String(parsedState.utm_medium);
                        if (parsedState?.referrer) stateReferrer = String(parsedState.referrer);
                        if (parsedState?.native === true) initiatedFromNative = true;
                    } catch (_) {}
                }

                // Only trust gender explicitly passed in this OAuth session state to prevent stale localStorage cross-contamination
                const pendingGender = stateGender;
                const pendingAge = stateAge || undefined;
                let savedReferral: string | undefined = stateReferralCode;
                try {
                    if (!savedReferral) savedReferral = localStorage.getItem('referralCode') || undefined;
                    if (!stateUtmSource) stateUtmSource = localStorage.getItem('lp_utm_source') || undefined;
                    if (!stateUtmMedium) stateUtmMedium = localStorage.getItem('lp_utm_medium') || undefined;
                    if (!stateReferrer) stateReferrer = localStorage.getItem('lp_referrer') || undefined;
                    localStorage.removeItem('pendingUserGender');
                    localStorage.removeItem('pendingUserAge');
                } catch (_) {}

                const res = await axios.post(`${apiUrl}/auth/google`, {
                    code,
                    redirect_uri,
                    gender: pendingGender,
                    age: pendingAge,
                    platform: (initiatedFromNative || isNativePlatform()) ? 'android' : 'web',
                    ...(stateIntent ? { intent: stateIntent } : {}),
                    ...(stateCountry ? { country: stateCountry } : {}),
                    ...(stateLookingFor ? { looking_for: stateLookingFor } : {}),
                    ...(savedReferral ? { referralCode: savedReferral } : {}),
                    ...(stateUtmSource ? { utm_source: stateUtmSource } : {}),
                    ...(stateUtmMedium ? { utm_medium: stateUtmMedium } : {}),
                    ...(stateReferrer ? { referrer: stateReferrer } : {})
                });

                if (res.data.token) {
                    const nextRoute = (res.data.requiresOnboarding || res.data.isNewUser) ? '/onboarding' : '/dashboard';

                    // If OAuth ran in Chrome Custom Tab for the Android app, return session to MainActivity
                    if (initiatedFromNative && !isNativePlatform()) {
                        const appParams = new URLSearchParams({
                            token: res.data.token,
                            userId: String(res.data.userId || ''),
                            next: nextRoute
                        });
                        if (res.data.user) {
                            appParams.set('user', JSON.stringify(res.data.user));
                        }
                        const appReturnUrl = `lifepartner://auth-callback?${appParams.toString()}`;
                        setNativeDeepLink(appReturnUrl);
                        setStatus('Returning to LifePartner AI app...');
                        window.location.href = appReturnUrl;
                        return;
                    }

                    const requiresOnboarding = Boolean(res.data.requiresOnboarding || res.data.isNewUser);
                    await persistAuthenticatedSession({
                        ...res.data,
                        onboardingCompleted: !requiresOnboarding,
                    });
                    if (res.data.isNewUser) {
                        growthTracker.trackRegistrationCompleted(res.data.user?.gender || pendingGender, 'google_oauth');
                    }
                    if (requiresOnboarding) {
                        setStatus('Welcome! Setting up your profile & photo upload...');
                        router.replace('/onboarding');
                    } else {
                        setStatus('Success! Redirecting...');
                        router.replace('/dashboard');
                    }
                }
            } catch (err: any) {
                console.error("Google Auth Error", err);
                setHasError(true);
                setStatus(`Login Failed: ${err.response?.data?.error || err.message}`);
                redirectTimer = setTimeout(() => router.push('/login'), 3000);
            }
        };

        exchangeCode();
        return () => {
            if (redirectTimer) clearTimeout(redirectTimer);
        };
    }, [searchParams, router]);

    return (
        <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-white dark:bg-gray-950 px-6 text-center">
            <div className="flex flex-col items-center gap-4 max-w-sm">
                {!hasError && (
                    <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                )}
                <p className={`text-xl font-semibold ${hasError ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-200'}`}>{status}</p>
                {hasError && (
                    <Link
                        href="/login"
                        className="mt-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-lg transition-colors"
                    >
                        Back to Login
                    </Link>
                )}
                {nativeDeepLink && (
                    <a
                        href={nativeDeepLink}
                        className="mt-2 px-6 py-3 rounded-xl bg-indigo-600 text-white font-bold text-sm shadow-lg"
                    >
                        Open LifePartner AI App
                    </a>
                )}
            </div>
        </div>
    );
}

export default function GoogleCallbackPage() {
    return (
        <Suspense fallback={<div>Loading...</div>}>
            <GoogleCallbackContent />
        </Suspense>
    );
}
