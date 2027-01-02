'use client';

import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { api, restorePersistentAuthSession, performClientLogout, hasExplicitLogoutFlag, clearExplicitLogoutFlag } from '@/lib/api';
import { Notifications, cacheAuthTokenForWorker, cacheSessionBackup } from '@/lib/notifications';
import { growthTracker } from '@/lib/growthTracker';

interface User {
    id: string;
    name: string;
    email: string;
    photoUrl?: string;
    is_premium?: boolean;
    is_admin?: boolean;
    free_direct_messages?: number;
    coins?: number;
    gender?: string | null;
    age?: number | null;
    onboarding_completed?: boolean;
    is_verified?: boolean;
    isVerified?: boolean;
    isIdVerified?: boolean;
    isEmailVerified?: boolean;
}

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
    login: (userData: User, token: string, requiresOnboarding?: boolean) => Promise<void>;
    logout: () => void;
    updateUser: (updates: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [needsOnboarding, setNeedsOnboarding] = useState(false);
    const router = useRouter();
    const pathname = usePathname();
    const pathnameRef = useRef(pathname);
    pathnameRef.current = pathname;

    useEffect(() => {
        const init = async () => {
            try {
                // Safeguard LocalStorage for In-App Browsers
                let storedUser = null;
                let token = null;
                try {
                    storedUser = localStorage.getItem('user');
                    token = localStorage.getItem('token');
                } catch (storageErr) {
                    console.warn("LocalStorage blocked", storageErr);
                }

                // Respect explicit logout so we never auto-restore stale cookies or bounce to /onboarding
                if (hasExplicitLogoutFlag() && (!token || token === 'null')) {
                    setUser(null);
                    setNeedsOnboarding(false);
                    setIsLoading(false);
                    return;
                }

                if (storedUser) {
                    // 1. Optimistic Load
                    setUser(JSON.parse(storedUser));
                }

                // Recover userId/token from localStorage, AndroidBridge, CacheStorage, or HttpOnly cookie
                let userIdHint = localStorage.getItem('userId');
                if (!userIdHint || !token || token === 'null') {
                    const restored = await restorePersistentAuthSession();
                    if (restored) {
                        token = restored.token || token;
                        userIdHint = restored.userId || userIdHint;
                        if (!storedUser) {
                            try {
                                const recoveredUserStr = localStorage.getItem('user');
                                if (recoveredUserStr) setUser(JSON.parse(recoveredUserStr));
                            } catch (_) {}
                        }
                    }
                }

                if (userIdHint || (token && token !== 'null')) {
                    // 2. Fresh Data Fetch (runs once on mount, not on every route transition)
                    try {
                        const freshProfile = await api.profile.getMe();
                        if (hasExplicitLogoutFlag()) return;
                        
                        // 3. Attempt to fetch a token for Socket.io if missing from localStorage
                        if (!localStorage.getItem('token')) {
                            try {
                                const { token } = await api.auth.getToken();
                                if (token && !hasExplicitLogoutFlag()) {
                                    localStorage.setItem('token', token);
                                }
                            } catch (tokenErr) {
                                console.warn("Could not silently recover socket token", tokenErr);
                            }
                        }

                        if (hasExplicitLogoutFlag()) return;

                        // Transform profile to User object (adapter) — preserve distinct ID vs email verification flags
                        const isIdVerified = Boolean(freshProfile.isIdVerified ?? freshProfile.isVerified);
                        const isEmailVerified = Boolean(freshProfile.isEmailVerified ?? freshProfile.is_verified);
                        const updatedUser = {
                            id: freshProfile.userId || freshProfile.id,
                            name: freshProfile.name || freshProfile.full_name,
                            full_name: freshProfile.full_name || freshProfile.name,
                            avatar_url: freshProfile.avatar_url || freshProfile.photoUrl,
                            is_verified: isIdVerified,
                            isVerified: isIdVerified,
                            isIdVerified,
                            isEmailVerified,
                            email: freshProfile.email,
                            photoUrl: freshProfile.photoUrl,
                            is_premium: freshProfile.is_premium,
                            is_admin: freshProfile.is_admin,
                            free_direct_messages: freshProfile.free_direct_messages,
                            gender: freshProfile.gender,
                            age: freshProfile.age
                        };
                        setUser(updatedUser);
                        try {
                            localStorage.setItem('user', JSON.stringify(updatedUser));
                            if (updatedUser.id) localStorage.setItem('userId', updatedUser.id);
                        } catch (e) { /* ignore */ }

                        // Sync with native Android Bridge immediately
                        if (typeof window !== 'undefined') {
                            const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
                            if (bridge) {
                                if (typeof bridge.loginUser === 'function') {
                                    bridge.loginUser(updatedUser.id);
                                }
                                const currentToken = localStorage.getItem('token') || token;
                                if (currentToken) {
                                    cacheAuthTokenForWorker(currentToken);
                                    if (typeof bridge.setAuthToken === 'function') {
                                        bridge.setAuthToken(currentToken);
                                    }
                                }
                            }
                        }

                        // Auto-Register FCM Push Token for all active users
                        Notifications.init().catch(console.error);
                        growthTracker.trackDailyActive(updatedUser.id, 'session_open');

                        // Mandatory 2-Step Onboarding Redirect for incomplete profiles
                        const hasCompletedOnboarding = Boolean(
                            freshProfile.onboarding_completed === true ||
                            (freshProfile.onboarding_completed !== false && freshProfile.gender && freshProfile.age && (freshProfile.city || freshProfile.location?.city))
                        );
                        const hydratedUser = { ...updatedUser, onboarding_completed: hasCompletedOnboarding };
                        setUser(hydratedUser);
                        try {
                            await cacheSessionBackup({
                                token: localStorage.getItem('token') || token,
                                userId: hydratedUser.id,
                                user: hydratedUser,
                                onboardingCompleted: hasCompletedOnboarding,
                            });
                        } catch (_) {}
                        if (hasExplicitLogoutFlag()) return;
                        setNeedsOnboarding(!hasCompletedOnboarding);
                        if (!hasCompletedOnboarding) {
                            try {
                                localStorage.removeItem('onboarding_completed');
                            } catch (_) {}
                            const currentPath = pathnameRef.current;
                            if (currentPath && !currentPath.startsWith('/onboarding') && !currentPath.startsWith('/register') && !currentPath.startsWith('/login') && !currentPath.startsWith('/auth/callback')) {
                                console.warn("⚠️ Mandatory Onboarding Redirect triggered: Incomplete profile");
                                router.replace('/onboarding');
                            }
                        } else {
                            try {
                                localStorage.setItem('onboarding_completed', 'true');
                            } catch (_) {}
                        }

                    } catch (apiErr) {
                        console.error("Token verification failed", apiErr);
                    }
                }
            } catch (e) {
                console.error("Auth Hydrate Failed", e);
            } finally {
                setIsLoading(false);
            }
        };

        init();

        // 4. Background Token Auto-Refresh (Every 25 minutes — stable across navigations)
        const refreshInterval = setInterval(async () => {
            try {
                if (localStorage.getItem('token') || localStorage.getItem('userId')) {
                    const res = await api.auth.getToken();
                    if (res?.token) {
                        await cacheSessionBackup({
                            token: res.token,
                            userId: res.userId || localStorage.getItem('userId'),
                        });
                    }
                }
            } catch (err) {
                console.warn("Background token refresh skipped", err);
            }
        }, 25 * 60 * 1000);

        // 5. Daily Active Heartbeat + Sliding Session Refresh on Android/Web Foreground Resume
        let lastForegroundSyncAt = 0;
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                const uid = localStorage.getItem('userId');
                if (uid) {
                    growthTracker.trackDailyActive(uid, 'app_foreground');
                    const now = Date.now();
                    if (now - lastForegroundSyncAt > 15 * 60 * 1000) {
                        lastForegroundSyncAt = now;
                        api.profile.getMe().catch(() => {});
                        api.auth.getToken().then((res: any) => {
                            if (res?.token) {
                                cacheSessionBackup({
                                    token: res.token,
                                    userId: res.userId || localStorage.getItem('userId'),
                                });
                            }
                        }).catch(() => {});
                    }
                }
            }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            clearInterval(refreshInterval);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, []);

    useEffect(() => {
        if (!needsOnboarding || !pathname || hasExplicitLogoutFlag()) return;
        if (user?.onboarding_completed === true || (typeof window !== 'undefined' && localStorage.getItem('onboarding_completed') === 'true')) {
            setNeedsOnboarding(false);
            return;
        }
        if (!pathname.startsWith('/onboarding') && !pathname.startsWith('/register') && !pathname.startsWith('/login') && !pathname.startsWith('/auth/callback')) {
            router.replace('/onboarding');
        }
    }, [needsOnboarding, user?.onboarding_completed, pathname, router]);

    const login = useCallback(async (userData: User, token: string, requiresOnboarding?: boolean) => {
        clearExplicitLogoutFlag();
        const userWithOnboarding = { ...userData, onboarding_completed: !requiresOnboarding };
        setUser(userWithOnboarding);
        setNeedsOnboarding(Boolean(requiresOnboarding));

        await cacheSessionBackup({
            token,
            userId: userWithOnboarding.id,
            user: userWithOnboarding,
            onboardingCompleted: !requiresOnboarding,
        });

        // Auto-Register FCM Push Token on Login
        Notifications.init().catch(console.error);
        growthTracker.trackDailyActive(userData.id, 'login', true);

        if (requiresOnboarding) {
            try {
                localStorage.removeItem('onboarding_completed');
            } catch (_) {}
            router.replace('/onboarding');
        } else {
            try {
                localStorage.setItem('onboarding_completed', 'true');
            } catch (_) {}
            router.replace('/dashboard');
        }
    }, [router]);

    const logout = useCallback(async () => {
        setUser(null);
        setNeedsOnboarding(false);
        await performClientLogout();
        try { localStorage.clear(); } catch (_) {}
        router.replace('/login?logged_out=1');
    }, [router]);

    const updateUser = useCallback((updates: Partial<User>) => {
        if (updates.onboarding_completed === true) {
            setNeedsOnboarding(false);
            try { localStorage.setItem('onboarding_completed', 'true'); } catch (_) {}
        } else if (updates.onboarding_completed === false) {
            setNeedsOnboarding(true);
            try { localStorage.removeItem('onboarding_completed'); } catch (_) {}
        }
        setUser(prev => {
            if (!prev) return null;
            const updated = { ...prev, ...updates };
            try { localStorage.setItem('user', JSON.stringify(updated)); } catch (_) {}
            return updated;
        });
    }, []);

    const authValue = useMemo(
        () => ({ user, isLoading, login, logout, updateUser }),
        [user, isLoading, login, logout, updateUser]
    );

    return (
        <AuthContext.Provider value={authValue}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used within AuthProvider");
    return context;
};
