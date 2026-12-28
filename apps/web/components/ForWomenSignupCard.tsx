'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Crown, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { startGoogleOAuthFlow } from '@/lib/notifications';
import { growthTracker } from '@/lib/growthTracker';
import { detectVisitorGeo } from '@/lib/geoDetect';

/**
 * Instant women-first signup widget embedded directly in /for-women hero
 * so high-intent female visitors convert in 1 click without extra page hops.
 */
export default function ForWomenSignupCard() {
    const router = useRouter();
    const { login: authLogin } = useAuth();
    const toast = useToast();
    const [fullName, setFullName] = useState('');
    const [age, setAge] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [blurPhotos, setBlurPhotos] = useState(true);
    const [selectedGender, setSelectedGender] = useState<'Female' | 'Male'>('Female');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        try {
            const params = new URLSearchParams(window.location.search);
            const ref = params.get('ref') || params.get('code');
            const utmSource = params.get('utm_source');
            const utmMedium = params.get('utm_medium');
            if (ref) localStorage.setItem('referralCode', ref.trim().toUpperCase());
            if (utmSource) localStorage.setItem('lp_utm_source', utmSource);
            if (utmMedium) localStorage.setItem('lp_utm_medium', utmMedium);
            if (document.referrer) localStorage.setItem('lp_referrer', document.referrer);
        } catch (_) {}
    }, []);

    const getAttribution = () => {
        const params = new URLSearchParams(window.location.search);
        const geo = detectVisitorGeo();
        const country = geo.country && geo.country !== 'Worldwide' ? geo.country : '';
        return {
            country,
            referralCode: (params.get('ref') || params.get('code') || localStorage.getItem('referralCode') || '').trim().toUpperCase(),
            utm_source: params.get('utm_source') || localStorage.getItem('lp_utm_source') || '',
            utm_medium: params.get('utm_medium') || localStorage.getItem('lp_utm_medium') || '',
            referrer: document.referrer || localStorage.getItem('lp_referrer') || '',
        };
    };

    const handleGoogle = () => {
        const isFemale = selectedGender === 'Female';
        const lookingFor = isFemale ? 'Male' : 'Female';
        growthTracker.trackRegistrationStarted(selectedGender);
        try {
            localStorage.setItem('pendingUserGender', selectedGender);
            if (isFemale) {
                localStorage.setItem('pendingPhotoPrivacy', blurPhotos ? 'blurred_until_accept' : 'public');
            } else {
                localStorage.removeItem('pendingPhotoPrivacy');
            }
            if (age) localStorage.setItem('pendingUserAge', age);
        } catch (_) {}
        const attr = getAttribution();
        if (attr.country) localStorage.setItem('pendingUserCountry', attr.country);
        startGoogleOAuthFlow({
            gender: selectedGender,
            looking_for: lookingFor,
            age: age || '',
            intent: 'matrimony',
            country: attr.country,
            ...(attr.referralCode ? { referralCode: attr.referralCode } : {}),
            ...(attr.utm_source ? { utm_source: attr.utm_source } : {}),
            ...(attr.utm_medium ? { utm_medium: attr.utm_medium } : {}),
            ...(attr.referrer ? { referrer: attr.referrer } : {}),
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = fullName.trim();
        const parsedAge = parseInt(age, 10);
        if (!trimmedName || !email.trim() || password.trim().length < 6) {
            toast.error('Please enter your name, email, and a password (6+ chars).');
            return;
        }
        if (!age || isNaN(parsedAge) || parsedAge < 18 || parsedAge > 99) {
            toast.error('Please enter a valid age (18+).');
            return;
        }

        const isFemale = selectedGender === 'Female';
        const lookingFor = isFemale ? 'Male' : 'Female';
        setLoading(true);
        growthTracker.trackRegistrationStarted(selectedGender);
        try {
            const attr = getAttribution();
            localStorage.setItem('pendingUserGender', selectedGender);
            if (isFemale) {
                localStorage.setItem('pendingPhotoPrivacy', blurPhotos ? 'blurred_until_accept' : 'public');
            } else {
                localStorage.removeItem('pendingPhotoPrivacy');
            }
            localStorage.setItem('pendingUserAge', String(parsedAge));
            localStorage.setItem('pendingUserName', trimmedName);
            if (attr.country) localStorage.setItem('pendingUserCountry', attr.country);

            const cleanEmail = email.trim().toLowerCase();
            const res = await api.auth.register({
                full_name: trimmedName,
                age: parsedAge,
                gender: selectedGender,
                looking_for: lookingFor,
                intent: 'matrimony',
                email: cleanEmail,
                password: password.trim(),
                ...(attr.country ? { location_name: attr.country } : {}),
                ...(attr.referralCode ? { referralCode: attr.referralCode } : {}),
                ...(attr.utm_source ? { utm_source: attr.utm_source } : {}),
                ...(attr.utm_medium ? { utm_medium: attr.utm_medium } : {}),
                ...(attr.referrer ? { referrer: attr.referrer } : {}),
            });

            if (res.requiresVerification) {
                localStorage.setItem('pendingVerificationEmail', cleanEmail);
                localStorage.setItem('pendingVerificationJustDispatched', 'true');
                toast.success('We sent a 6-digit verification code to your email!');
                router.push('/register?resume_otp=1');
                return;
            }

            if (res.token) {
                localStorage.removeItem('matches_cache_v2');
                localStorage.removeItem('lifepartner_onboarding_data');
                localStorage.removeItem('lifepartner_onboarding_step');
                localStorage.removeItem('onboarding_completed');
                growthTracker.trackRegistrationCompleted(selectedGender, 'email_password');
                toast.success(isFemale
                    ? 'Welcome Queen! 👑 Your Free VIP & Blurred-Photo Lock are active!'
                    : 'Account created! Let’s complete your profile 🎉'
                );
                await authLogin({
                    id: res.userId,
                    name: trimmedName,
                    email: cleanEmail,
                    gender: selectedGender,
                    age: parsedAge,
                    is_premium: Boolean(res.user?.is_premium ?? isFemale),
                    onboarding_completed: false,
                }, res.token, true);
            }
        } catch (err: any) {
            toast.error(err?.message || 'Registration failed. Please check your details.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-md mx-auto mt-10 rounded-3xl bg-white dark:bg-gray-900 border border-pink-200 dark:border-pink-900/60 shadow-2xl p-6 text-left space-y-4">
            <div className="flex items-center justify-between gap-2">
                <div className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${selectedGender === 'Female' ? 'text-pink-700 dark:text-pink-300' : 'text-indigo-700 dark:text-indigo-300'}`}>
                    {selectedGender === 'Female' ? (
                        <Crown size={15} className="text-amber-500 fill-amber-500" />
                    ) : (
                        <ShieldCheck size={15} className="text-indigo-500" />
                    )}
                    <span>{selectedGender === 'Female' ? 'Instant Women-First Account' : 'Create Free Men’s Account'}</span>
                </div>
                {selectedGender === 'Female' && (
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-300 text-amber-950">
                        Women Only VIP
                    </span>
                )}
            </div>

            <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <span>Your Gender (Profile Owner)</span>
                    <span className="font-medium normal-case text-gray-400">Not partner gender</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        onClick={() => setSelectedGender('Female')}
                        className={`h-10 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            selectedGender === 'Female'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-sm ring-2 ring-rose-300'
                                : 'bg-pink-50/70 dark:bg-pink-950/30 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800 hover:border-pink-400'
                        }`}
                    >
                        <span>👩</span>
                        <span>Woman (Female)</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setSelectedGender('Male')}
                        className={`h-10 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            selectedGender === 'Male'
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-300'
                                : 'bg-gray-50 dark:bg-gray-950 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 hover:border-indigo-400'
                        }`}
                    >
                        <span>👨</span>
                        <span>Man (Male)</span>
                    </button>
                </div>
                {selectedGender === 'Female' && (
                    <p className="text-[10px] text-pink-700/90 dark:text-pink-300/90 font-medium">
                        Genuine women&apos;s profiles only. Free VIP direct chat unlocks after adding a real photo &amp; selfie check.
                    </p>
                )}
            </div>

            <button
                type="button"
                onClick={handleGoogle}
                className="w-full h-12 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-center gap-2.5 text-sm font-bold text-gray-800 dark:text-gray-100 shadow-sm transition-all cursor-pointer"
            >
                <img src="/icons/google.svg" className="w-4 h-4" alt="Google" />
                <span>{selectedGender === 'Female' ? 'Continue with Google (Woman / Female)' : 'Continue with Google (Man / Male)'}</span>
            </button>

            <div className="relative flex items-center justify-center">
                <div className="border-t border-gray-200 dark:border-gray-800 flex-1" />
                <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-gray-400">or quick email signup</span>
                <div className="border-t border-gray-200 dark:border-gray-800 flex-1" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                    <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full Name"
                        className="col-span-2 h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-pink-500"
                    />
                    <input
                        type="number"
                        required
                        min={18}
                        max={99}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        placeholder="Age (18+)"
                        className="col-span-1 h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-pink-500"
                    />
                </div>
                <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-pink-500"
                />
                <div className="relative">
                    <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password (min 6 chars)"
                        className="w-full h-11 px-3 pr-10 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-pink-500"
                    />
                    <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                    >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                </div>

                {selectedGender === 'Female' && (
                    <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-pink-50 dark:bg-pink-950/30 border border-pink-200/80 dark:border-pink-900/50 text-[11px] font-bold text-pink-800 dark:text-pink-200 cursor-pointer">
                        <span className="flex items-center gap-1.5">
                            <Lock size={13} className="shrink-0" />
                            Keep my photos blurred until I accept
                        </span>
                        <input
                            type="checkbox"
                            checked={blurPhotos}
                            onChange={(e) => setBlurPhotos(e.target.checked)}
                            className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                        />
                    </label>
                )}

                <button
                    type="submit"
                    disabled={loading}
                    className={`w-full h-12 rounded-2xl text-white font-extrabold text-sm shadow-lg hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${
                        selectedGender === 'Female'
                            ? 'bg-gradient-to-r from-pink-600 via-rose-500 to-purple-600'
                            : 'bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700'
                    }`}
                >
                    <span>
                        {loading
                            ? (selectedGender === 'Female' ? 'Creating Free VIP Account...' : 'Creating Account...')
                            : (selectedGender === 'Female' ? 'Create Free Women VIP Account' : 'Create Free Men’s Account')}
                    </span>
                    <ArrowRight size={16} />
                </button>
            </form>

            <div className="flex flex-col gap-2 pt-1">
                <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span className="flex items-center gap-1"><ShieldCheck size={12} className="text-emerald-500" /> Zero telemarketer calls</span>
                    <Link href="/login" className="font-bold text-pink-600 hover:underline">Already registered? Log in</Link>
                </div>
            </div>
        </div>
    );
}
