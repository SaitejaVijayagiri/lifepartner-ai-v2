'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, restorePersistentAuthSession, hasExplicitLogoutFlag, clearExplicitLogoutFlag } from '@/lib/api';
import { resolveAuthenticatedRedirectPath } from '@/lib/onboardingUtils';
import { Notifications, startGoogleOAuthFlow, cacheSessionBackup } from '@/lib/notifications';
import { useAuth } from '@/context/AuthContext';
import { Eye, EyeOff, ArrowLeft, Sparkles } from 'lucide-react';

export default function LoginPage() {
    const router = useRouter();
    const { login: authLogin } = useAuth();
    const [form, setForm] = useState({ email: '', password: '' });
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    // Auto-redirect if already logged in (respecting incomplete onboarding state & explicit logout)
    useEffect(() => {
        let cancelled = false;
        let isExplicitLogoutUrl = false;
        try {
            const params = new URLSearchParams(window.location.search);
            isExplicitLogoutUrl = params.get('logged_out') === '1';
        } catch (_) {}

        if (isExplicitLogoutUrl || hasExplicitLogoutFlag()) {
            return () => { cancelled = true; };
        }

        const resolveDestination = (fallbackUser?: any) => {
            try {
                const storedUser = localStorage.getItem('user') || (fallbackUser ? JSON.stringify(fallbackUser) : null);
                return resolveAuthenticatedRedirectPath(
                    localStorage.getItem('onboarding_completed'),
                    storedUser
                );
            } catch (_) {
                return '/onboarding';
            }
        };
        const userId = localStorage.getItem('userId');
        const token = localStorage.getItem('token');
        if (userId && token && token !== 'null') {
            router.replace(resolveDestination());
            return;
        }
        restorePersistentAuthSession().then((restored) => {
            if (!cancelled && restored?.token && !hasExplicitLogoutFlag()) {
                router.replace(resolveDestination(restored.user));
            }
        }).catch(() => {});
        return () => { cancelled = true; };
    }, [router]);

    const handleLogin = async () => {
        try {
            setError('');

            // Client-side email format validation
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!form.email.trim() || !emailRegex.test(form.email.trim())) {
                setError('Please enter a valid email address.');
                return;
            }
            if (!form.password) {
                setError('Please enter your password.');
                return;
            }

            setLoading(true);
            clearExplicitLogoutFlag();
            const res = await api.auth.login({ email: form.email.trim().toLowerCase(), password: form.password.trim() });
            const requiresOnboarding = Boolean(res.isNewUser || res.requiresOnboarding);
            // Token is persisted across localStorage, AndroidBridge, IndexedDB, CacheStorage, and HttpOnly session cookie.
            if (res.token && res.user) {
                await authLogin(
                    {
                        ...res.user,
                        id: res.user.id || res.userId,
                    },
                    res.token,
                    requiresOnboarding
                );
            } else if (res.token) {
                await cacheSessionBackup({
                    token: res.token,
                    userId: res.userId,
                    user: res.user,
                    onboardingCompleted: !requiresOnboarding,
                });
                Notifications.init().catch(console.error);
            } else {
                localStorage.setItem('userId', res.userId);
                if (res.user) {
                    try { localStorage.setItem('user', JSON.stringify(res.user)); } catch (_) {}
                }
            }
            // Clear old cached matches so user gets fresh recommendations immediately
            localStorage.removeItem('matches_cache_v2');
            if (requiresOnboarding) {
                try { localStorage.removeItem('onboarding_completed'); } catch (_) {}
                router.replace('/onboarding');
            } else {
                try { localStorage.setItem('onboarding_completed', 'true'); } catch (_) {}
                router.replace('/dashboard');
            }
        } catch (err: any) {
            // If unverified — redirect to OTP verification screen on /register with accurate dispatch state
            if (err.message?.toLowerCase().includes('verify your email')) {
                localStorage.setItem('pendingVerificationEmail', form.email.trim().toLowerCase());
                if (err.data?.otpDispatched !== false) {
                    localStorage.setItem('pendingVerificationJustDispatched', 'true');
                } else {
                    localStorage.removeItem('pendingVerificationJustDispatched');
                }
                if (typeof err.data?.retryAfter === 'number' && err.data.retryAfter > 0) {
                    localStorage.setItem('pendingVerificationRetryAfter', String(err.data.retryAfter));
                }
                router.push('/register?resume_otp=1');
                return;
            }
            setError(err.message || 'Login failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-[100dvh] lg:h-[100dvh] flex flex-col lg:flex-row font-sans bg-slate-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 overflow-x-hidden overflow-y-auto lg:overflow-hidden">
            {/* Noise Texture Overlay */}
            <div className="fixed inset-0 opacity-[0.03] pointer-events-none z-50 mix-blend-multiply"
                style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }}>
            </div>

            <style jsx global>{`
                input::-ms-reveal,
                input::-ms-clear {
                    display: none;
                }
            `}</style>

            {/* Left Panel: Image */}
            <div className="hidden lg:block w-full lg:w-5/12 h-64 lg:h-full relative flex-shrink-0 lg:border-r border-gray-200 dark:border-gray-800 overflow-hidden group">
                {/* Premium Overlay */}
                <div className="absolute inset-0 bg-indigo-900/10 mix-blend-multiply z-10 transition-opacity duration-700 group-hover:opacity-0"></div>
                <img
                    src="/images/login-hero-final.jpg"
                    alt="Royal Indian Wedding"
                    className="absolute inset-0 w-full h-full object-cover grayscale-[0%] group-hover:scale-105 transition-all duration-[20000ms]"
                />

                {/* Text Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-12 text-white z-20">
                    <div className="mb-8">
                        <div className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-xl flex items-center justify-center mb-6 shadow-lg border border-white/20">
                            <Sparkles size={24} className="text-white" />
                        </div>
                        <h1 className="text-4xl font-extrabold tracking-tight mb-4 drop-shadow-lg leading-tight">
                            Start Your Journey <br /> To Forever.
                        </h1>
                        <p className="text-lg text-indigo-100 font-light opacity-90 max-w-sm">
                            &ldquo;The best thing to hold onto in life is each other.&rdquo;
                        </p>
                    </div>
                </div>

                <Link href="/" className="absolute top-8 left-8 z-30 flex items-center gap-2 text-white/80 hover:text-white transition-colors text-sm font-bold uppercase tracking-widest backdrop-blur-sm px-4 py-2 rounded-full hover:bg-white/10">
                    <ArrowLeft size={16} /> Back to Home
                </Link>
            </div>

            {/* Right Panel: Form */}
            <div className="w-full lg:w-7/12 lg:h-full lg:overflow-y-auto flex items-center justify-center p-4 py-8 relative z-10 bg-slate-50 dark:bg-gray-900">
                {/* Background Blobs for specific interest */}
                <div className="absolute top-[-10%] right-[-10%] w-96 h-96 bg-purple-200/50 rounded-full mix-blend-multiply filter blur-[80px] opacity-70 animate-pulse"></div>
                <div className="absolute bottom-[-10%] left-[-10%] w-96 h-96 bg-indigo-200/50 rounded-full mix-blend-multiply filter blur-[80px] opacity-70 animate-pulse delay-1000"></div>

                <div className="max-w-md w-full bg-white dark:bg-gray-950 p-6 sm:p-10 rounded-3xl shadow-xl space-y-6 sm:space-y-8 relative z-20 border border-gray-100 dark:border-gray-800 animate-in fade-in slide-in-from-right-8 duration-700"><div className="flex items-center justify-between lg:hidden"><Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors">← Back to Home</Link></div>
                    <div className="text-center">
                        <div className="flex p-1 bg-gray-100 dark:bg-gray-900 rounded-2xl mb-6 border border-gray-200 dark:border-gray-800">
                            <button
                                type="button"
                                className="flex-1 py-2.5 rounded-xl text-xs font-black bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md transition-all"
                            >
                                Sign In
                            </button>
                            <Link
                                href="/register?new=true"
                                className="flex-1 py-2.5 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-all flex items-center justify-center"
                            >
                                Create New Account
                            </Link>
                        </div>
                        <h2 className="text-3xl font-extrabold text-gray-900 dark:text-gray-100 tracking-tight">Welcome Back</h2>
                        <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm font-medium">Please enter your details to sign in.</p>
                    </div>

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!loading) handleLogin();
                        }}
                        className="space-y-5"
                    >
                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide ml-1">Email</label>
                            <Input
                                type="email"
                                autoComplete="email"
                                placeholder="name@example.com"
                                className="h-12 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-gray-950 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all rounded-xl font-medium"
                                value={form.email}
                                onChange={e => setForm({ ...form, email: e.target.value })}
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide ml-1">Password</label>
                            <div className="relative">
                                <Input
                                    type={showPassword ? "text" : "password"}
                                    autoComplete="current-password"
                                    placeholder="••••••••"
                                    className="h-12 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-gray-950 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all pr-11 rounded-xl font-medium"
                                    value={form.password}
                                    onChange={e => setForm({ ...form, password: e.target.value })}
                                />
                                <button
                                    type="button"
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-gray-400 dark:text-gray-500 hover:text-indigo-600 focus:outline-none transition-colors"
                                >
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>
                            <div className="flex justify-end pt-1">
                                <Link href="/forgot-password" className="text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:underline">
                                    Forgot password?
                                </Link>
                            </div>
                        </div>

                        {error && (
                            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-100 dark:border-red-900 flex items-center gap-3 text-red-600 dark:text-red-400 text-sm font-medium animate-in fade-in zoom-in duration-300">
                                <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                                {error}
                            </div>
                        )}

                        <Button
                            type="submit"
                            className="w-full h-12 bg-indigo-600 text-white hover:bg-indigo-700 text-lg font-bold tracking-wide shadow-lg shadow-indigo-200 dark:shadow-indigo-950 transition-all hover:scale-[1.02] active:scale-[0.98] rounded-xl"
                            disabled={loading}
                        >
                            {loading ? (
                                <div className="flex items-center justify-center gap-2">
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                    <span>Signing In...</span>
                                </div>
                            ) : 'Sign In'}
                        </Button>
                    </form>

                    <div className="relative flex py-2 items-center">
                        <div className="flex-grow border-t border-gray-200 dark:border-gray-800"></div>
                        <span className="flex-shrink-0 mx-4 text-gray-400 dark:text-gray-500 text-[10px] font-bold uppercase tracking-widest">Or Continue With</span>
                        <div className="flex-grow border-t border-gray-200 dark:border-gray-800"></div>
                    </div>

                    <div>
                        <button
                            type="button"
                            onClick={() => {
                                startGoogleOAuthFlow();
                            }}
                            className="w-full flex items-center justify-center h-12 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-all group shadow-sm hover:shadow-md hover:border-gray-300 dark:hover:border-gray-600"
                        >
                            <img src="/icons/google.svg" className="w-5 h-5 mr-3 group-hover:scale-110 transition-transform" alt="Google" />
                            <span className="text-sm font-bold text-gray-600 dark:text-gray-200 group-hover:text-gray-900 dark:group-hover:text-white">Continue with Google</span>
                        </button>
                    </div>

                    <p className="text-center text-sm text-gray-500 dark:text-gray-400 pt-2">
                        Don&apos;t have an account? <Link href="/register?new=true" className="text-indigo-600 font-bold hover:text-indigo-800 transition-colors hover:underline decoration-indigo-200 underline-offset-4">Create one for free</Link>
                    </p>
                    <p className="text-center text-xs text-pink-600 dark:text-pink-400 font-semibold">
                        <Link href="/for-women?utm_source=login_page&utm_medium=internal" className="hover:underline">
                            Women get 100% Free Lifetime VIP &amp; blurred-photo privacy →
                        </Link>
                    </p>

                    <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-center gap-4 text-[11px] text-gray-400 font-medium">
                        <span className="flex items-center gap-1 text-green-600 dark:text-green-400 font-bold">🔒 256-Bit SSL Secured</span>
                        <span>•</span>
                        <span className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-bold">🛡️ Verified Profiles</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
