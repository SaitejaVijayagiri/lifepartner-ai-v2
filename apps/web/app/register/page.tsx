'use client';
import { useToast } from '@/components/ui/Toast';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, hasExplicitLogoutFlag } from '@/lib/api';
import { suggestEmailFix, getInboxShortcut } from '@/lib/emailUtils';

import { Eye, EyeOff, Sparkles, ArrowLeft, Crown, ShieldCheck, Lock, ExternalLink } from 'lucide-react';
import { startGoogleOAuthFlow } from '@/lib/notifications';
import { growthTracker } from '@/lib/growthTracker';
import { useAuth } from '@/context/AuthContext';
import GoogleGenderModal from '@/components/GoogleGenderModal';

const TESTIMONIALS = [
    { quote: "Women-first safety with blurred-photo privacy and zero telemarketer spam.", author: "Women-First Matrimony Protection" },
    { quote: "Selfie verification is kept clearly separate from email confirmation — no Govt ID required.", author: "Transparent Identity Standards" },
    { quote: "Direct audio and video calling without disclosing personal mobile numbers.", author: "Masked Contact Security" }
];

function RegisterForm() {
    const router = useRouter();
    const { login: authLogin } = useAuth();
    const searchParams = useSearchParams();
    const referralCodeParam = searchParams.get('code') || searchParams.get('ref');
    const intentParam = searchParams.get('intent') || 'matrimony';
    const isDating = intentParam.toLowerCase() === 'dating';

    const [form, setForm] = useState({ full_name: '', email: '', password: '', referralCode: '', gender: '', looking_for: searchParams.get('looking_for') || '', age: '' });
    const [loading, setLoading] = useState(false);
    const [activeTestimonial, setActiveTestimonial] = useState(0);
    const [showPassword, setShowPassword] = useState(false);
    const toast = useToast();

    useEffect(() => {
        const interval = setInterval(() => {
            setActiveTestimonial(prev => (prev + 1) % TESTIMONIALS.length);
        }, 5000);
        return () => clearInterval(interval);
    }, []);

    // Auto-fill Referral Code and Check Auth
    useEffect(() => {
        // Auth check (require valid token and respect explicit logout)
        const userId = localStorage.getItem('userId');
        const token = localStorage.getItem('token');
        if (userId && token && token !== 'null' && !hasExplicitLogoutFlag()) {
            const isOnboarded = localStorage.getItem('onboarding_completed') === 'true';
            router.replace(isOnboarded ? '/dashboard' : '/onboarding');
            return;
        }

        if (referralCodeParam) {
            const cleanRef = referralCodeParam.trim().toUpperCase();
            setForm(prev => ({ ...prev, referralCode: cleanRef }));
            if (cleanRef) {
                localStorage.setItem('referralCode', cleanRef);
            }
        } else {
            // Check stored code
            const saved = localStorage.getItem('referralCode');
            if (saved && saved.trim()) {
                setForm(prev => ({ ...prev, referralCode: saved.trim().toUpperCase() }));
            }
        }

        const countryParam = searchParams.get('country');
        if (countryParam && countryParam !== 'Worldwide') {
            localStorage.setItem('pendingUserCountry', countryParam);
        }

        // Never silently pre-select gender from URL query params (e.g. ?gender=Female on blog/SEO links)
        // so visitors always explicitly choose the profile owner's own gender before registering.
        // Preserve pending choices when resuming OTP verification from /for-women or /login.
        if (searchParams.get('resume_otp') !== '1') {
            localStorage.removeItem('pendingUserGender');
            localStorage.removeItem('pendingPhotoPrivacy');
            setForm(prev => ({ ...prev, gender: '' }));
        }
    }, [referralCodeParam, searchParams, router]);

    const [showOtp, setShowOtp] = useState(false);
    const [otp, setOtp] = useState('');
    const [resendCooldown, setResendCooldown] = useState(0);
    const [resendLoading, setResendLoading] = useState(false);
    const [showGoogleGenderModal, setShowGoogleGenderModal] = useState(false);
    const verifyingOtpRef = useRef(false);

    // Restore pending OTP state — but NOT if coming from a fresh "Create Account" CTA (?new=true)
    useEffect(() => {
        const isNewSignup = searchParams.get('new') === 'true';
        if (isNewSignup) {
            // Clear stale pending state so fresh register form is shown
            localStorage.removeItem('pendingVerificationEmail');
            localStorage.removeItem('pendingVerificationJustDispatched');
            localStorage.removeItem('pendingVerificationRetryAfter');
            return;
        }
        const pendingEmail = localStorage.getItem('pendingVerificationEmail');
        if (pendingEmail && searchParams.get('resume_otp') === '1') {
            setForm(prev => ({ ...prev, email: pendingEmail }));
            setShowOtp(true);
            const savedRetry = parseInt(localStorage.getItem('pendingVerificationRetryAfter') || '0', 10);
            localStorage.removeItem('pendingVerificationRetryAfter');
            if (localStorage.getItem('pendingVerificationJustDispatched') === 'true') {
                localStorage.removeItem('pendingVerificationJustDispatched');
                setResendCooldown(savedRetry > 0 ? savedRetry : 60);
                toast.success('A verification code was sent to your email!');
            } else if (savedRetry > 0) {
                setResendCooldown(savedRetry);
            }
        }
    }, [searchParams]);

    // Countdown timer for Resend OTP
    useEffect(() => {
        if (resendCooldown <= 0) return;
        const t = setTimeout(() => setResendCooldown(c => c - 1), 1000);
        return () => clearTimeout(t);
    }, [resendCooldown]);

    const handleResendOtp = async () => {
        try {
            setResendLoading(true);
            const data = await api.auth.resendOtp(form.email.trim().toLowerCase());
            setResendCooldown(typeof data?.retryAfter === 'number' && data.retryAfter > 0 ? data.retryAfter : 60);
            toast.success(data?.message || 'Verification code sent! Check your inbox.');
        } catch (err: any) {
            if (typeof err?.data?.retryAfter === 'number' && err.data.retryAfter > 0) {
                setResendCooldown(err.data.retryAfter);
            }
            toast.error(err?.message || 'Failed to resend code. Please try again.');
        } finally {
            setResendLoading(false);
        }
    };

    const [slowRequest, setSlowRequest] = useState(false);

    const handleRegister = async () => {
        try {
            const trimmedName = form.full_name.trim();
            if (!form.gender) {
                document.getElementById('register-gender-selector')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                toast.error('Please select whether you are joining as Female or Male.');
                return;
            }
            if (!trimmedName || !form.email.trim() || !form.password) {
                toast.error('Please fill in all fields.');
                return;
            }
            const parsedAge = parseInt(form.age, 10);
            if (!form.age || isNaN(parsedAge) || parsedAge < 18 || parsedAge > 99) {
                toast.error('Please enter a valid age (must be 18 or older).');
                return;
            }
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(form.email.trim())) {
                toast.error('Please enter a valid email address.');
                return;
            }
            if (form.password.trim().length < 6) {
                toast.error('Password must be at least 6 characters.');
                return;
            }
            setLoading(true);
            growthTracker.trackRegistrationStarted(form.gender || undefined);
            // Save pending demographic details so they survive OTP flow
            localStorage.setItem('pendingUserGender', form.gender);
            localStorage.setItem('pendingUserAge', String(parsedAge));
            localStorage.setItem('pendingUserName', trimmedName);

            // Show 'slow' hint after 6s — common on Render free tier cold starts
            const slowTimer = setTimeout(() => setSlowRequest(true), 6000);
            try {
                const savedCountry = searchParams.get('country') || localStorage.getItem('pendingUserCountry') || '';
                const cleanEmail = form.email.trim().toLowerCase();
                const res = await api.auth.register({
                    ...form,
                    full_name: trimmedName,
                    age: parsedAge,
                    gender: form.gender,
                    intent: intentParam, utm_source: searchParams.get('utm_source') || localStorage.getItem('lp_utm_source') || undefined, utm_medium: searchParams.get('utm_medium') || localStorage.getItem('lp_utm_medium') || undefined, referrer: (typeof document !== 'undefined' ? document.referrer : '') || localStorage.getItem('lp_referrer') || undefined,
                    ...(savedCountry && savedCountry !== 'Worldwide' ? { location_name: savedCountry } : {}),
                    email: cleanEmail,
                    password: form.password.trim()
                });
                if (res.requiresVerification) {
                    localStorage.setItem('pendingVerificationEmail', cleanEmail);
                    setResendCooldown(typeof res.retryAfter === 'number' && res.retryAfter > 0 ? res.retryAfter : 60);
                    setShowOtp(true);
                    toast.success(res.otpDispatched === false
                        ? 'Please enter the verification code already sent to your email.'
                        : 'We sent a 6-digit verification code to your email!'
                    );
                } else if (res.token) {
                    localStorage.removeItem('matches_cache_v2');
                    localStorage.removeItem('lifepartner_onboarding_data');
                    localStorage.removeItem('lifepartner_onboarding_step');
                    localStorage.removeItem('onboarding_completed');
                    localStorage.setItem('userId', res.userId);
                    localStorage.setItem('token', res.token);
                    const registeredUser = {
                        id: res.userId,
                        name: trimmedName,
                        email: cleanEmail,
                        gender: form.gender,
                        age: parsedAge,
                        is_premium: form.gender === 'Female',
                        onboarding_completed: false
                    };
                    growthTracker.trackRegistrationCompleted(form.gender, 'email_password');
                    toast.success(form.gender === 'Female'
                        ? 'Welcome Queen! 👑 Your Free VIP & Women-First Safety tools are active!'
                        : 'Account created! Let’s complete your profile 🎉'
                    );
                    await authLogin(registeredUser, res.token, true);
                }
            } finally {
                clearTimeout(slowTimer);
                setSlowRequest(false);
            }
        } catch (err: any) {
            console.error("Registration Error", err);
            const errorMsg = err.message || "Registration failed. Please check your network or try again.";
            if (errorMsg.toLowerCase().includes("already exists") || errorMsg.toLowerCase().includes("already registered")) {
                toast.error("An account with this email already exists — please Sign In instead.");
            } else {
                toast.error(errorMsg);
            }
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (otpOverride?: string) => {
        const cleanOtp = (otpOverride ?? otp).replace(/\D/g, '').slice(0, 6);
        if (cleanOtp.length < 6 || verifyingOtpRef.current) return;
        verifyingOtpRef.current = true;
        try {
            setLoading(true);
            const res = await api.auth.verifyOtp({ email: form.email.trim().toLowerCase(), otp: cleanOtp });
            if (res.token) {
                localStorage.removeItem('pendingVerificationEmail');
                localStorage.removeItem('matches_cache_v2');
                localStorage.removeItem('lifepartner_onboarding_data');
                localStorage.removeItem('lifepartner_onboarding_step');
                localStorage.setItem('userId', res.userId);
                localStorage.setItem('token', res.token);

                const savedGender = res.user?.gender || form.gender || localStorage.getItem('pendingUserGender') || '';
                const savedAge = parseInt(localStorage.getItem('pendingUserAge') || form.age || '24', 10);
                const savedName = localStorage.getItem('pendingUserName') || form.full_name || '';

                const verifiedUser = {
                    id: res.userId,
                    name: res.user?.name || savedName,
                    email: form.email.trim().toLowerCase(),
                    gender: savedGender,
                    age: res.user?.age || savedAge,
                    is_premium: Boolean(res.user?.is_premium ?? (savedGender === 'Female')),
                    onboarding_completed: res.requiresOnboarding === false
                };
                growthTracker.trackRegistrationCompleted(savedGender, 'email_otp');

                try { localStorage.removeItem('onboarding_completed'); } catch (_) {}
                // Background sync to ensure profile has gender and age persisted (draft only so onboarding/gender lock are not triggered early)
                try {
                    api.profile.updateProfile({
                        name: res.user?.name || savedName,
                        gender: savedGender,
                        age: res.user?.age || savedAge,
                        is_premium: Boolean(res.user?.is_premium ?? (savedGender === 'Female')),
                        onboarding_completed: false,
                        isDraft: true
                    }).catch(() => {});
                } catch (_) {}

                if (typeof window !== 'undefined') {
                    const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
                    if (bridge) {
                        if (typeof bridge.loginUser === 'function') bridge.loginUser(res.userId);
                        if (typeof bridge.setAuthToken === 'function') bridge.setAuthToken(res.token);
                    }
                }
                toast.success(savedGender === 'Female'
                    ? 'Email verified! Welcome Queen! 👑 Your Free VIP & Women-First Safety tools are active!'
                    : 'Email verified! Let’s complete your profile 🎉'
                );
                await authLogin(verifiedUser, res.token, res.requiresOnboarding !== false);
            }
        } catch (err: any) {
            const msg = err?.message || '';
            if (msg.toLowerCase().includes('expired')) {
                toast.error('OTP expired — please tap Resend for a new code.');
            } else if (msg.toLowerCase().includes('not found')) {
                toast.error('Email not found. Please go back and register again.');
            } else {
                toast.error(msg || 'Invalid OTP. Please check the code and try again.');
            }
        } finally {
            verifyingOtpRef.current = false;
            setLoading(false);
        }
    };

    if (showOtp) {
        const inboxShortcut = getInboxShortcut(form.email);
        return (
            <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50 dark:bg-gray-900 font-sans text-gray-900 dark:text-gray-100 relative overflow-x-hidden overflow-y-auto px-4 py-6">
                {/* Background Blobs for OTP Screen */}
                <div className="absolute top-0 left-0 w-full h-full overflow-hidden -z-10">
                    <div className="absolute top-[20%] left-[30%] w-[50%] h-[50%] bg-indigo-200/50 rounded-full mix-blend-multiply filter blur-[80px] opacity-70 animate-pulse"></div>
                </div>

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!loading && otp.length >= 6) handleVerifyOtp();
                    }}
                    className="max-w-md w-full bg-white dark:bg-gray-950 p-6 sm:p-10 rounded-3xl shadow-xl text-center space-y-6 ring-1 ring-gray-100 dark:ring-gray-800"
                >
                    <div className="mb-4 flex justify-center">
                        <div className="w-16 h-16 bg-indigo-50 dark:bg-indigo-950/60 rounded-full flex items-center justify-center mx-auto text-indigo-600 dark:text-indigo-400 shadow-sm">
                            <Sparkles size={32} />
                        </div>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">Verify Your Email</h2>
                    <div className="space-y-2.5">
                        <p className="text-gray-500 dark:text-gray-400 text-sm sm:text-base">We sent a 6-digit code to<br /><strong className="text-gray-900 dark:text-gray-100 break-all">{form.email}</strong></p>
                        {inboxShortcut && (
                            <a
                                href={inboxShortcut.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
                            >
                                <span>{inboxShortcut.label}</span>
                                <ExternalLink size={12} />
                            </a>
                        )}
                    </div>

                    <Input
                        name="otp"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoFocus
                        value={otp}
                        onChange={e => {
                            const cleaned = e.target.value.replace(/\D/g, '').slice(0, 6);
                            setOtp(cleaned);
                            if (cleaned.length === 6 && !loading) {
                                handleVerifyOtp(cleaned);
                            }
                        }}
                        placeholder="000000"
                        autoComplete="one-time-code"
                        className="text-center text-2xl sm:text-3xl tracking-[0.45em] sm:tracking-[0.8em] font-mono h-14 sm:h-16 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 focus:border-indigo-500 rounded-xl transition-all"
                        maxLength={6}
                    />

                    <Button
                        type="submit"
                        className="w-full h-14 bg-indigo-600 text-white hover:bg-indigo-700 text-lg font-bold rounded-xl shadow-lg shadow-indigo-200 dark:shadow-indigo-950 transition-all hover:scale-[1.02]"
                        disabled={loading || otp.length < 6}
                    >
                        {loading ? 'Verifying...' : 'Verify & Continue'}
                    </Button>

                    <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center px-2 leading-relaxed">
                        Don&apos;t see the email? Check <strong>Spam</strong> or <strong>Promotions</strong> — delivery can occasionally take a few minutes. The code stays valid for 30 minutes.
                    </p>

                    <div className="relative flex py-1 items-center">
                        <div className="flex-grow border-t border-gray-200 dark:border-gray-800"></div>
                        <span className="flex-shrink mx-3 text-[10px] font-bold uppercase tracking-wider text-gray-400">or skip waiting</span>
                        <div className="flex-grow border-t border-gray-200 dark:border-gray-800"></div>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            const chosen = form.gender || localStorage.getItem('pendingUserGender') || '';
                            const selectedAge = form.age || localStorage.getItem('pendingUserAge') || '';
                            const selectedCountry = localStorage.getItem('pendingUserCountry') || '';
                            localStorage.removeItem('pendingVerificationEmail');
                            startGoogleOAuthFlow({
                                ...(chosen ? { gender: chosen, looking_for: chosen === 'Female' ? 'Male' : 'Female' } : {}),
                                age: selectedAge,
                                intent: intentParam,
                                country: selectedCountry,
                                referralCode: form.referralCode
                            });
                        }}
                        className="w-full flex items-center justify-center h-12 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-all shadow-sm"
                    >
                        <img src="/icons/google.svg" className="w-5 h-5 mr-3" alt="Google" />
                        <span className="text-sm font-bold text-gray-700 dark:text-gray-200">
                            Continue with Google (Instant Verification)
                        </span>
                    </button>

                    <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center px-2 leading-relaxed">
                        By signing up, you agree to our{' '}
                        <Link href="/terms" target="_blank" className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">Terms of Service</Link>
                        {' '}and{' '}
                        <Link href="/privacy" target="_blank" className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">Privacy Policy</Link>.
                    </p>

                    {/* Resend OTP */}
                    <div className="flex flex-col items-center gap-2">
                        {resendCooldown > 0 ? (
                            <p className="text-sm text-gray-400 dark:text-gray-500">
                                Resend code in <span className="font-bold text-indigo-600">{resendCooldown}s</span>
                            </p>
                        ) : (
                            <button
                                type="button"
                                onClick={handleResendOtp}
                                disabled={resendLoading}
                                className="text-sm font-bold text-indigo-600 hover:text-indigo-800 hover:underline transition-colors disabled:opacity-50"
                            >
                                {resendLoading ? 'Sending...' : 'Didn\u0027t receive a code? Resend'}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                localStorage.removeItem('pendingVerificationEmail');
                                setShowOtp(false);
                                setOtp('');
                            }}
                            className="text-xs text-gray-400 dark:text-gray-500 hover:text-indigo-600 font-medium transition-colors"
                        >
                            Change Email / Go Back
                        </button>
                    </div>
                </form>
            </div>
        );
    }

    return (
        <div className="min-h-[100dvh] lg:h-[100dvh] flex flex-col lg:flex-row font-sans bg-slate-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 relative overflow-x-hidden overflow-y-auto lg:overflow-hidden">
            {/* Noise Texture Overlay */}
            <div className="fixed inset-0 opacity-[0.03] pointer-events-none z-50 mix-blend-multiply"
                style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }}>
            </div>

            <style jsx global>{`
                @keyframes blob {
                  0% { transform: translate(0px, 0px) scale(1); }
                  33% { transform: translate(30px, -50px) scale(1.1); }
                  66% { transform: translate(-20px, 20px) scale(0.9); }
                  100% { transform: translate(0px, 0px) scale(1); }
                }
                .animate-blob {
                  animation: blob 10s infinite alternate;
                }
                @keyframes scroll-up {
                    0% { transform: translateY(0); }
                    100% { transform: translateY(-50%); }
                }
                .animate-scroll-vertical {
                    animation: scroll-up 20s linear infinite;
                }
                .animate-scroll-vertical:hover {
                    animation-play-state: paused;
                }
                input::-ms-reveal,
                input::-ms-clear {
                    display: none;
                }
            `}</style>

            {/* Background Aurora - Light Mode */}
            <div className="absolute top-0 left-0 w-full h-full overflow-hidden -z-10 bg-slate-50 dark:bg-gray-900">
                <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-purple-200/50 rounded-full mix-blend-multiply filter blur-[80px] opacity-60 animate-blob"></div>
                <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-indigo-200/50 rounded-full mix-blend-multiply filter blur-[80px] opacity-60 animate-blob animation-delay-2000"></div>
            </div>

            {/* Left Panel: Dynamic Hero Image & Tagline */}
            <div className="hidden lg:block w-full lg:w-5/12 h-64 lg:h-full relative flex-shrink-0 lg:border-r border-gray-200 dark:border-gray-800 overflow-hidden group">
                <div className="absolute inset-0 bg-purple-900/10 mix-blend-multiply z-10"></div>
                <img
                    src={isDating ? "/images/orbital.jpg" : "/images/register-hero-wiki.jpg"}
                    alt={isDating ? "Worldwide Dating" : "Wedding Promise"}
                    className="absolute inset-0 w-full h-full object-cover grayscale-[0%] group-hover:scale-105 transition-all duration-[20000ms]"
                />

                {/* Gradient Overlay for Text Readability */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex flex-col justify-end p-8 lg:p-12 text-white z-20">
                    <div className="mb-4 lg:mb-8">
                        <div className="w-10 h-10 bg-white/20 backdrop-blur-md rounded-lg flex items-center justify-center mb-4 border border-white/30">
                            <Sparkles size={20} className="text-white" />
                        </div>
                        <h1 className="text-2xl lg:text-4xl font-extrabold tracking-tight mb-2 lg:mb-4 drop-shadow-md">LifePartner AI</h1>
                        <p className="text-sm lg:text-xl text-indigo-100 font-light mb-6 opacity-90 hidden lg:block leading-relaxed">
                            {isDating
                                ? '"Connect with verified singles worldwide. Instant free direct chat & real connections."'
                                : '"Where tradition meets technology. Find your perfect match today."'
                            }
                        </p>

                        {/* Scrolling Testimonials - Vertical Marquee */}
                        <div className="h-48 overflow-hidden relative mask-linear-gradient">
                            <div className="animate-scroll-vertical space-y-4">
                                {[...TESTIMONIALS, ...TESTIMONIALS].map((t, i) => (
                                    <div key={i} className="bg-white/10 backdrop-blur-md p-4 rounded-xl border border-white/10 shadow-lg">
                                        <p className="text-sm italic font-medium mb-2 opacity-95 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
                                        <div className="flex items-center gap-2">
                                            <div className="w-4 h-1 bg-indigo-400 rounded-full"></div>
                                            <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">{t.author}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <Link href="/" className="absolute top-8 left-8 z-30 flex items-center gap-2 text-white/70 hover:text-white transition-colors text-sm font-bold uppercase tracking-widest bg-black/20 px-3 py-1.5 rounded-full backdrop-blur-sm hover:bg-black/30">
                    <ArrowLeft size={16} /> Back to Home
                </Link>
            </div>

            {/* Right Panel: Clean Form */}
            <div className="w-full lg:w-7/12 lg:h-full lg:overflow-y-auto flex items-start justify-center p-4 sm:p-6 lg:py-8 relative z-10">
                <div className="max-w-sm w-full my-auto bg-white dark:bg-gray-950 p-6 sm:p-8 rounded-3xl shadow-2xl space-y-5 animate-in fade-in slide-in-from-right-8 duration-700 ring-1 ring-gray-100 dark:ring-gray-800">
                    <div className="flex items-center justify-between lg:hidden">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors"
                        >
                            ← Back to Home
                        </Link>
                    </div>
                    <div className="text-center">
                        <div className="grid grid-cols-2 p-1 bg-gray-100 dark:bg-gray-900 rounded-2xl mb-5 border border-gray-200 dark:border-gray-800">
                            <Link href="/login" className="block">
                                <button
                                    type="button"
                                    className="w-full py-2.5 px-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-all truncate"
                                >
                                    Sign In
                                </button>
                            </Link>
                            <button
                                type="button"
                                className="w-full py-2.5 px-2 rounded-xl text-xs font-black bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md transition-all truncate"
                            >
                                Create Account
                            </button>
                        </div>
                        <h2 className="text-3xl font-extrabold text-gray-900 dark:text-gray-100 tracking-tight">Create Account</h2>
                        <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm font-medium">
                            {isDating ? 'Intentional Dating • Masked Contacts • Free Mutual Chat.' : 'Privacy-first matrimony with zero telemarketer spam.'}
                        </p>
                    </div>

                    {/* Women Safety & VIP Guarantee Banner */}
                    <div className="p-3 rounded-2xl bg-gradient-to-r from-pink-500/10 via-rose-500/10 to-purple-500/10 border border-pink-200 dark:border-pink-900/60 flex items-center gap-2.5 text-left">
                        <div className="w-8 h-8 rounded-full bg-pink-100 dark:bg-pink-950 flex items-center justify-center shrink-0">
                            <ShieldCheck size={16} className="text-pink-600 dark:text-pink-400" />
                        </div>
                        <div className="text-[11px] leading-tight">
                            <p className="font-extrabold text-pink-700 dark:text-pink-300">Women-First Safety Guarantee</p>
                            <p className="text-slate-500 dark:text-slate-400 mt-0.5">Zero Telemarketer Calls • Blurred Photos • AI Anti-Creep Shield</p>
                        </div>
                    </div>

                    <div className="space-y-4">
                        {/* Gender Selection at the top with unambiguous Self vs Partner phrasing */}
                        <div id="register-gender-selector" className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 ml-1">
                                <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Your Gender (Profile Owner)</label>
                                <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500">Not who you seek</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        growthTracker.trackRegistrationStarted('Female');
                                        setForm({ ...form, gender: 'Female', looking_for: 'Male' });
                                        localStorage.setItem('pendingUserGender', 'Female');
                                    }}
                                    className={`relative h-12 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 border transition-all ${
                                        form.gender === 'Female'
                                            ? 'bg-rose-600 text-white border-rose-600 shadow-md ring-2 ring-rose-300'
                                            : 'bg-pink-50/70 dark:bg-pink-950/30 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800 hover:border-pink-400'
                                    }`}
                                >
                                    <span>👩</span>
                                    <span>Woman (Female)</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        growthTracker.trackRegistrationStarted('Male');
                                        setForm({ ...form, gender: 'Male', looking_for: 'Female' });
                                        localStorage.setItem('pendingUserGender', 'Male');
                                        localStorage.removeItem('pendingPhotoPrivacy');
                                    }}
                                    className={`h-12 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 border transition-all ${
                                        form.gender === 'Male'
                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                            : 'bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 hover:border-gray-300'
                                    }`}
                                >
                                    <span>👨</span>
                                    <span>Man (Male)</span>
                                </button>
                            </div>
                            {searchParams.get('gender') === 'Female' && !form.gender && (
                                <p className="text-[11px] text-pink-700 dark:text-pink-300 font-semibold bg-pink-50/80 dark:bg-pink-950/30 border border-pink-200 dark:border-pink-900/50 rounded-lg px-2.5 py-1.5">
                                    Please confirm the profile owner&apos;s gender below: tap <strong>Woman</strong> for women&apos;s VIP perks, or <strong>Man</strong> for a men&apos;s profile.
                                </p>
                            )}
                            {form.gender === 'Female' && (
                                <div className="p-2.5 rounded-xl bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-900/40 text-[11px] text-pink-800 dark:text-pink-200 flex items-center gap-2 animate-in fade-in duration-200 mt-1.5">
                                    <Crown size={15} className="text-amber-500 fill-amber-500 shrink-0" />
                                    <span><strong>Genuine Women Only:</strong> Free Lifetime VIP direct chat unlocks with a real photo &amp; optional blue selfie badge + blurred-photo lock.</span>
                                </div>
                            )}
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide ml-1">Full Name</label>
                            <Input
                                placeholder="e.g. Aditi Rao"
                                className="h-12 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-gray-950 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all rounded-xl font-medium"
                                value={form.full_name}
                                onChange={e => setForm({ ...form, full_name: e.target.value })}
                            />
                        </div>

                        {/* Age Input */}
                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide ml-1">Age (18+)</label>
                            <Input
                                type="number"
                                min={18}
                                max={99}
                                placeholder="e.g. 24"
                                className="h-12 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-gray-950 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all rounded-xl font-medium"
                                value={form.age}
                                onChange={e => setForm({ ...form, age: e.target.value })}
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide ml-1">Email Address</label>
                            <Input
                                type="email"
                                autoComplete="email"
                                placeholder="aditi@example.com"
                                className="h-12 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-gray-950 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all rounded-xl font-medium"
                                value={form.email}
                                onChange={e => setForm({ ...form, email: e.target.value })}
                            />
                            {(() => {
                                const suggested = suggestEmailFix(form.email);
                                if (!suggested) return null;
                                return (
                                    <button
                                        type="button"
                                        onClick={() => setForm(prev => ({ ...prev, email: suggested }))}
                                        className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline ml-1 text-left"
                                    >
                                        Did you mean <strong>{suggested}</strong>? Tap to fix
                                    </button>
                                );
                            })()}
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide ml-1">Password</label>
                            <div className="relative">
                                <Input
                                    type={showPassword ? "text" : "password"}
                                    autoComplete="new-password"
                                    placeholder="Min 6 characters"
                                    className="h-12 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-gray-950 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all pr-11 rounded-xl font-medium"
                                    value={form.password}
                                    onChange={e => setForm({ ...form, password: e.target.value })}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter' && !loading) handleRegister();
                                    }}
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
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide ml-1">Referral Code or LP-ID (Optional)</label>
                            <Input
                                placeholder="e.g. SAIT1234 or LP-SAIT1234"
                                className="h-12 bg-indigo-50 dark:bg-indigo-950/30 border-indigo-100 dark:border-indigo-900 text-indigo-700 dark:text-indigo-200 placeholder:text-indigo-300 dark:placeholder:text-indigo-500 focus:bg-white dark:focus:bg-gray-950 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all rounded-xl font-bold uppercase tracking-widest text-sm"
                                value={form.referralCode}
                                onChange={e => {
                                    const nextVal = e.target.value.toUpperCase();
                                    setForm({ ...form, referralCode: nextVal });
                                    const cleaned = nextVal.trim();
                                    if (cleaned) {
                                        localStorage.setItem('referralCode', cleaned);
                                    } else {
                                        localStorage.removeItem('referralCode');
                                    }
                                }}
                            />
                            {form.referralCode.trim() && <p className="text-[10px] text-emerald-600 font-bold mt-1 ml-1">✓ Referral code applied (+20 Coins after onboarding &amp; photo)</p>}
                        </div>
                    </div>

                    <Button
                        className="w-full h-12 bg-indigo-600 text-white hover:bg-indigo-700 text-lg font-bold tracking-wide shadow-lg shadow-indigo-200 dark:shadow-none transition-all hover:scale-[1.02] rounded-xl"
                        onClick={handleRegister}
                        disabled={loading}
                    >
                        {loading ? (
                            <span className="flex items-center gap-2 justify-center">
                                <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full"></span>
                                {slowRequest ? 'Server waking up… almost there' : 'Creating Profile...'}
                            </span>
                        ) : 'Sign Up Free'}
                    </Button>

                    <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center px-2 leading-relaxed">
                        By signing up, you agree to our{' '}
                        <Link href="/terms" target="_blank" className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">Terms of Service</Link>
                        {' '}and{' '}
                        <Link href="/privacy" target="_blank" className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">Privacy Policy</Link>.
                    </p>

                    <div className="relative flex py-2 items-center">
                        <div className="flex-grow border-t border-gray-200 dark:border-gray-800"></div>
                        <span className="flex-shrink-0 mx-4 text-gray-400 dark:text-gray-500 text-[10px] font-bold uppercase tracking-widest">Or Continue With</span>
                        <div className="flex-grow border-t border-gray-200 dark:border-gray-800"></div>
                    </div>

                    <div>
                        <button
                            type="button"
                            onClick={() => {
                                if (form.gender === 'Female' || form.gender === 'Male') {
                                    const chosen = form.gender;
                                    growthTracker.trackRegistrationStarted(chosen);
                                    const selectedAge = form.age || localStorage.getItem('pendingUserAge') || '';
                                    localStorage.setItem('pendingUserGender', chosen);
                                    if (chosen === 'Female') {
                                        localStorage.setItem('pendingPhotoPrivacy', 'blurred_until_accept');
                                    } else {
                                        localStorage.removeItem('pendingPhotoPrivacy');
                                    }
                                    if (selectedAge) {
                                        localStorage.setItem('pendingUserAge', selectedAge);
                                    }
                                    const selectedCountry = localStorage.getItem('pendingUserCountry') || '';
                                    startGoogleOAuthFlow({
                                        gender: chosen,
                                        looking_for: chosen === 'Female' ? 'Male' : 'Female',
                                        age: selectedAge,
                                        intent: intentParam,
                                        country: selectedCountry,
                                        referralCode: form.referralCode
                                    });
                                } else {
                                    setShowGoogleGenderModal(true);
                                }
                            }}
                            className="w-full flex items-center justify-center h-12 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-all group shadow-sm hover:shadow-md hover:border-gray-300 dark:hover:border-gray-600"
                        >
                            <img src="/icons/google.svg" className="w-5 h-5 mr-3 group-hover:scale-110 transition-transform" alt="Google" />
                            <span className="text-sm font-bold text-gray-700 dark:text-gray-200 group-hover:text-gray-900 dark:group-hover:text-white">
                                {form.gender === 'Female' ? 'Continue with Google (Claim Free Queen VIP)' : 'Continue with Google'}
                            </span>
                        </button>
                    </div>

                    <GoogleGenderModal
                        open={showGoogleGenderModal}
                        onClose={() => setShowGoogleGenderModal(false)}
                        onSelectGender={(chosen) => {
                            setShowGoogleGenderModal(false);
                            const lookingFor = chosen === 'Female' ? 'Male' : 'Female';
                            setForm(prev => ({ ...prev, gender: chosen, looking_for: lookingFor }));
                            growthTracker.trackRegistrationStarted(chosen);
                            localStorage.setItem('pendingUserGender', chosen);
                            if (chosen === 'Female') {
                                localStorage.setItem('pendingPhotoPrivacy', 'blurred_until_accept');
                            } else {
                                localStorage.removeItem('pendingPhotoPrivacy');
                            }
                            const selectedAge = form.age || localStorage.getItem('pendingUserAge') || '';
                            if (selectedAge) localStorage.setItem('pendingUserAge', selectedAge);
                            const selectedCountry = localStorage.getItem('pendingUserCountry') || '';
                            startGoogleOAuthFlow({
                                gender: chosen,
                                looking_for: lookingFor,
                                age: selectedAge,
                                intent: intentParam,
                                country: selectedCountry,
                                referralCode: form.referralCode
                            });
                        }}
                    />

                    <p className="text-center text-sm text-gray-500 dark:text-gray-400 pt-2">
                        Already have an account? <Link href="/login" className="text-indigo-600 dark:text-indigo-400 font-bold hover:text-indigo-800 transition-colors hover:underline decoration-indigo-200 underline-offset-4">Log in</Link>
                    </p>
                    <p className="text-center text-xs text-pink-600 dark:text-pink-400 font-semibold">
                        <Link href="/for-women?utm_source=register_page&utm_medium=internal" className="hover:underline">
                            See how we protect women with Free Lifetime VIP &amp; Photo Shield →
                        </Link>
                    </p>
                </div>
            </div>
        </div>
    );
}

export default function RegisterPage() {
    return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-900">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-600"></div>
        </div>}>
            <RegisterForm />
        </Suspense>
    );
}
