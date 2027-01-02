'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import NextImage from 'next/image';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { ArrowRight, Bot, Video, Heart, Shield, Sparkles, Smartphone, Users, CheckCircle, Zap, BrainCircuit, ShieldCheck, Lock, MapPin, Calendar, Camera, Eye, EyeOff, UserPlus, Crown, Download } from 'lucide-react';
import Footer from '@/components/Footer';
import Navbar from '@/components/Navbar';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import FloatingMobileSignupBar from '@/components/FloatingMobileSignupBar';
import WomenSafetyBanner from '@/components/WomenSafetyBanner';
import GlobalOverviewBanner from '@/components/GlobalOverviewBanner';
import GoogleGenderModal from '@/components/GoogleGenderModal';
import VerifiedCommunityMarquee from '@/components/VerifiedCommunityMarquee';
import GooglePlayTesterCard from '@/components/GooglePlayTesterCard';
import { useLanguage } from '@/context/LanguageContext';
import VerificationBadge from '@/components/VerificationBadge';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { api, restorePersistentAuthSession } from '@/lib/api';
import { suggestEmailFix, getInboxShortcut } from '@/lib/emailUtils';
import { detectVisitorGeo, VisitorGeo } from '@/lib/geoDetect';
import { normalizeCountryName } from '@/lib/locationAutofill';
import { isNativePlatform, Notifications, startGoogleOAuthFlow } from '@/lib/notifications';
import NativeAppGate from '@/components/NativeAppGate';
import { growthTracker } from '@/lib/growthTracker';
import { HOME_FAQS, MATRIMONY_COMPARISON_ROWS } from '@/lib/homeSeoData';

const AnimatedSearchSection = dynamic(() => import('@/components/AnimatedSearchSection'), { ssr: true });
const FeatureShowcaseSection = dynamic(() => import('@/components/FeatureShowcaseSection'), { ssr: true });
const ConnectionWorkflowSection = dynamic(() => import('@/components/ConnectionWorkflowSection'), { ssr: true });

export default function LandingPageClient() {
  const { t } = useLanguage();
  const { login: authLogin } = useAuth();
  const router = useRouter();
  const toast = useToast();

  const [preferBlurredPhotos, setPreferBlurredPhotos] = useState<boolean>(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userName, setUserName] = useState('');
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  // Live Visitor Geo & Curiosity Metrics
  const [visitorGeo, setVisitorGeo] = useState<VisitorGeo>({
    country: 'Worldwide',
    city: 'Global Singles',
    flag: '🌍',
    countryCode: 'GLOBAL',
    activeCount: 142,
    recentJoinedMinutes: 4
  });

  // Hero Dual Tab (Signup vs Search)
  const [heroTab, setHeroTab] = useState<'signup' | 'search'>('signup');
  const [signupForm, setSignupForm] = useState({
    full_name: '',
    email: '',
    password: '',
    age: '',
    gender: '',
    looking_for: '',
    intent: 'matrimony'
  });
  const [showPassword, setShowPassword] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);
  const [showGoogleGenderModal, setShowGoogleGenderModal] = useState(false);
  const [genderError, setGenderError] = useState(false);
  const [signupOtpStep, setSignupOtpStep] = useState(false);
  const [signupOtp, setSignupOtp] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [featuredMenPreview, setFeaturedMenPreview] = useState<any[]>([]);
  const [loadingMenPreview, setLoadingMenPreview] = useState(false);

  // Quick Match Finder State (keep quickGender unset until chosen so landing CTAs never prefill Male by default)
  const [quickGender, setQuickGender] = useState('');
  const [quickLookingFor, setQuickLookingFor] = useState('Female');
  const [quickIntent, setQuickIntent] = useState<'dating' | 'matrimony'>('matrimony');
  const [quickCountry, setQuickCountry] = useState('Worldwide');

  useEffect(() => {
    if (signupForm.gender !== 'Female' || featuredMenPreview.length > 0 || loadingMenPreview) return;
    let cancelled = false;
    setLoadingMenPreview(true);
    api.profile.getPublicFeatured()
      .then((res: any) => {
        if (cancelled) return;
        const pool = [...(res?.topRow || []), ...(res?.bottomRow || [])];
        const menMap = new Map<string, any>();
        for (const p of pool) {
          if (p?.id && String(p?.gender || '').toLowerCase() === 'male' && !menMap.has(p.id)) {
            menMap.set(p.id, p);
          }
        }
        setFeaturedMenPreview(Array.from(menMap.values()).slice(0, 3));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMenPreview(false);
      });
    return () => { cancelled = true; };
  }, [signupForm.gender, featuredMenPreview.length, loadingMenPreview]);

  useEffect(() => {
    try {
      const search = new URLSearchParams(window.location.search);
      const refCode = search.get('ref') || search.get('code');
      const utmSource = search.get('utm_source');
      const utmMedium = search.get('utm_medium');
      if (refCode) localStorage.setItem('referralCode', refCode.trim().toUpperCase());
      if (utmSource) localStorage.setItem('lp_utm_source', utmSource);
      if (utmMedium) localStorage.setItem('lp_utm_medium', utmMedium);
      if (document.referrer) localStorage.setItem('lp_referrer', document.referrer);
    } catch (_) {}
  }, []);

  const launchGoogleOAuthWithGender = (chosenGender: 'Female' | 'Male') => {
    setGenderError(false);
    const lookingFor = chosenGender === 'Female' ? 'Male' : 'Female';
    setSignupForm((prev) => ({ ...prev, gender: chosenGender, looking_for: lookingFor }));
    growthTracker.trackRegistrationStarted(chosenGender);

    localStorage.setItem('pendingUserGender', chosenGender);
    if (chosenGender === 'Female') {
      localStorage.setItem('pendingPhotoPrivacy', preferBlurredPhotos ? 'blurred_until_accept' : 'public');
    } else {
      localStorage.removeItem('pendingPhotoPrivacy');
    }
    if (signupForm.age) {
      localStorage.setItem('pendingUserAge', signupForm.age);
    }
    if (visitorGeo.country && visitorGeo.country !== 'Worldwide') {
      localStorage.setItem('pendingUserCountry', visitorGeo.country);
    }

    let resolvedReferral = '';
    try {
      const search = new URLSearchParams(window.location.search);
      resolvedReferral = (search.get('ref') || search.get('code') || localStorage.getItem('referralCode') || '').trim().toUpperCase();
    } catch (_) {}

    startGoogleOAuthFlow({
      gender: chosenGender,
      looking_for: lookingFor,
      age: signupForm.age || '',
      country: visitorGeo.country && visitorGeo.country !== 'Worldwide' ? visitorGeo.country : '',
      intent: signupForm.intent || 'matrimony',
      ...(resolvedReferral ? { referralCode: resolvedReferral } : {})
    });
  };

  const handleGoogleSignIn = () => {
    setGenderError(false);
    if (signupForm.gender === 'Female' || signupForm.gender === 'Male') {
      launchGoogleOAuthWithGender(signupForm.gender);
      return;
    }
    setShowGoogleGenderModal(true);
  };

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown(prev => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleInstantRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signupForm.gender) {
      setGenderError(true);
      toast.error("Please select whether you are Female or Male.");
      document.getElementById('hero-gender-selector')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setGenderError(false);
    if (!signupForm.full_name || !signupForm.email || !signupForm.password) {
      toast.error("Please fill in your name, email, and password.");
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(signupForm.email.trim())) {
      toast.error("Please enter a valid email address.");
      return;
    }
    if (signupForm.password.trim().length < 6) {
      toast.error("Password must be at least 6 characters long.");
      return;
    }
    const ageNum = parseInt(signupForm.age, 10);
    if (!signupForm.age || isNaN(ageNum) || ageNum < 18 || ageNum > 99) {
      toast.error("Please enter a valid age (18 - 99 years).");
      return;
    }

    setSignupLoading(true);
    localStorage.setItem('pendingUserGender', signupForm.gender);
    if (signupForm.gender === 'Female') {
      localStorage.setItem('pendingPhotoPrivacy', preferBlurredPhotos ? 'blurred_until_accept' : 'public');
    } else {
      localStorage.removeItem('pendingPhotoPrivacy');
    }
    localStorage.setItem('pendingUserAge', String(ageNum));
    localStorage.setItem('pendingUserName', signupForm.full_name.trim());
    if (visitorGeo.country && visitorGeo.country !== 'Worldwide') {
      localStorage.setItem('pendingUserCountry', visitorGeo.country);
    }

    let storedReferral = '';
    let storedUtmSource = '';
    let storedUtmMedium = '';
    let storedReferrer = '';
    try {
      const search = new URLSearchParams(window.location.search);
      storedReferral = search.get('ref') || search.get('code') || localStorage.getItem('referralCode') || '';
      storedUtmSource = search.get('utm_source') || localStorage.getItem('lp_utm_source') || '';
      storedUtmMedium = search.get('utm_medium') || localStorage.getItem('lp_utm_medium') || '';
      storedReferrer = document.referrer || localStorage.getItem('lp_referrer') || '';
    } catch (_) {}

    try {
      const res = await api.auth.register({
        ...signupForm,
        looking_for: signupForm.gender === 'Female' ? 'Male' : 'Female',
        full_name: signupForm.full_name.trim(),
        age: ageNum,
        ...(storedReferral ? { referralCode: storedReferral.trim().toUpperCase() } : {}),
        ...(storedUtmSource ? { utm_source: storedUtmSource } : {}),
        ...(storedUtmMedium ? { utm_medium: storedUtmMedium } : {}),
        ...(storedReferrer ? { referrer: storedReferrer } : {}),
        ...(visitorGeo.country && visitorGeo.country !== 'Worldwide' ? { location_name: visitorGeo.country } : {}),
        email: signupForm.email.trim().toLowerCase(),
        password: signupForm.password.trim()
      });

      if (res.requiresVerification) {
        setSignupOtpStep(true);
        setResendCooldown(typeof res.retryAfter === 'number' && res.retryAfter > 0 ? res.retryAfter : 60);
        toast.success(res.otpDispatched === false
          ? 'Please enter the verification code already sent to your email.'
          : `Verification code sent to ${signupForm.email.trim().toLowerCase()}!`
        );
      } else if (res.token) {
        localStorage.removeItem('matches_cache_v2');
        localStorage.removeItem('lifepartner_onboarding_data');
        localStorage.removeItem('lifepartner_onboarding_step');
        localStorage.removeItem('onboarding_completed');
        growthTracker.trackRegistrationCompleted(signupForm.gender, 'email_password');
        toast.success(signupForm.gender === 'Female'
          ? "Welcome Queen! 👑 Your Free VIP & Women-First Safety tools are active!"
          : "Account created successfully! Welcome 🎉"
        );
        authLogin({
          id: res.userId,
          name: signupForm.full_name.trim(),
          email: signupForm.email.trim(),
          gender: signupForm.gender,
          age: ageNum,
          is_premium: Boolean(res.user?.is_premium ?? signupForm.gender === 'Female'),
          onboarding_completed: false
        }, res.token, true);
      }
    } catch (err: any) {
      console.error("Instant registration error:", err);
      const msg = err.message || "Registration failed. Please check details.";
      if (msg.includes("already exists")) {
        toast.error("An account with this email already exists. Please log in!");
      } else {
        toast.error(msg);
      }
    } finally {
      setSignupLoading(false);
    }
  };

  const verifyingHeroOtpRef = useRef(false);

  const handleInstantVerifyOtp = async (e?: React.FormEvent, otpOverride?: string) => {
    if (e) e.preventDefault();
    const cleanOtp = (otpOverride ?? signupOtp).replace(/\D/g, '').slice(0, 6);
    if (!cleanOtp || cleanOtp.length < 6) {
      toast.error("Please enter the 6-digit verification code.");
      return;
    }
    if (verifyingHeroOtpRef.current) return;
    verifyingHeroOtpRef.current = true;

    setOtpLoading(true);
    try {
      const cleanEmail = signupForm.email.trim().toLowerCase();
      const res = await api.auth.verifyOtp({ email: cleanEmail, otp: cleanOtp });
      if (res.token) {
        localStorage.removeItem('matches_cache_v2');
        localStorage.removeItem('lifepartner_onboarding_data');
        localStorage.removeItem('lifepartner_onboarding_step');
        localStorage.removeItem('onboarding_completed');
        const resolvedGender = res.user?.gender || signupForm.gender;
        growthTracker.trackRegistrationCompleted(resolvedGender, 'email_otp');
        toast.success(resolvedGender === 'Female'
          ? "Email verified! Welcome Queen! 👑 Your Free VIP & Women-First Safety tools are active!"
          : "Email verified! Welcome to LifePartner AI 🎉"
        );
        authLogin({
          id: res.userId,
          name: res.user?.name || signupForm.full_name.trim(),
          email: cleanEmail,
          gender: resolvedGender,
          age: res.user?.age || parseInt(signupForm.age, 10) || 24,
          is_premium: Boolean(res.user?.is_premium ?? resolvedGender === 'Female'),
          onboarding_completed: res.requiresOnboarding === false
        }, res.token, res.requiresOnboarding !== false);
      }
    } catch (err: any) {
      toast.error(err.message || "Invalid OTP code. Please check and try again.");
    } finally {
      verifyingHeroOtpRef.current = false;
      setOtpLoading(false);
    }
  };

  const handleResendHeroOtp = async () => {
    try {
      const data = await api.auth.resendOtp(signupForm.email.trim().toLowerCase());
      setResendCooldown(typeof data?.retryAfter === 'number' && data.retryAfter > 0 ? data.retryAfter : 60);
      toast.success(data?.message || 'Verification code sent! Check your inbox.');
    } catch (err: any) {
      if (typeof err?.data?.retryAfter === 'number' && err.data.retryAfter > 0) {
        setResendCooldown(err.data.retryAfter);
      }
      toast.error(err?.message || 'Failed to resend code. Please try again.');
    }
  };

  useEffect(() => {
    // If running inside the native Android app, bypass the web landing page completely
    if (isNativePlatform()) {
      setIsNativeApp(true);
      return;
    }

    // Detect visitor geo & curiosity signals
    try {
      const detected = detectVisitorGeo();
      setVisitorGeo(detected);
    } catch (_) {}

    // Check if user is already logged in (recover across localStorage / IndexedDB / CacheStorage / cookie if needed)
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');
    const userStr = localStorage.getItem('user');
    setIsLoggedIn(!!(token && token !== 'null' && userId));
    if (userStr) {
      try {
        const u = JSON.parse(userStr);
        setUserName(u.full_name || u.name || '');
      } catch (_) {}
    }
    if (!token || token === 'null' || !userId) {
      restorePersistentAuthSession().then((restored) => {
        if (restored?.token) {
          setIsLoggedIn(true);
          try {
            const recoveredUser = localStorage.getItem('user');
            if (recoveredUser) {
              const u = JSON.parse(recoveredUser);
              setUserName(u.full_name || u.name || '');
            }
          } catch (_) {}
        }
      }).catch(() => {});
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const handleInstallWebApp = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice.catch(() => null);
      setDeferredPrompt(null);
    } else if (typeof window !== 'undefined') {
      toast.info("Open your browser menu (⋮ or Share icon) and choose 'Add to Home Screen' for instant Web App access.");
    }
  };

  const handleShareMatrimony = async () => {
    const shareData = {
      title: 'LifePartner AI | Privacy-First Matrimony & Serious Matchmaking',
      text: 'Find your life partner on LifePartner AI Matrimony! Selfie-verified profiles, zero telemarketer spam, free mutual-match chat, and Women-First privacy controls.',
      url: 'https://www.lifepartnerai.in/matrimony'
    };
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (e) {}
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(shareData.url);
      toast.success('Matrimony share link copied to clipboard!');
    }
  };

  if (isNativeApp) {
    return <NativeAppGate />;
  }

  return (
    <div id="landing-page-root" className="web-landing-page min-h-screen bg-slate-50 dark:bg-gray-900 font-sans text-gray-900 dark:text-gray-100 overflow-x-hidden selection:bg-indigo-100 selection:text-indigo-900 relative scroll-smooth">

      <style jsx>{`
        .glass-card {
          background: rgba(255, 255, 255, 0.78);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 255, 255, 0.65);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
          transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.35s cubic-bezier(0.22, 1, 0.36, 1);
        }
        :global(.dark) .glass-card {
          background: rgba(15, 23, 42, 0.85);
          border-color: rgba(51, 65, 85, 0.65);
        }
        .glass-card:hover {
          background: rgba(255, 255, 255, 0.92);
          transform: translate3d(0, -4px, 0);
          box-shadow: 0 12px 30px rgba(99, 102, 241, 0.12);
        }
        :global(.dark) .glass-card:hover {
          background: rgba(30, 41, 59, 0.95);
        }
        .animate-pulse-slow {
          animation: pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite;
        }
      `}</style>

      <Navbar />
      <WhatsAppFloat />

      {/* --- HERO SECTION --- */}
      <section className="relative pt-24 lg:pt-32 pb-16 lg:pb-24 overflow-hidden min-h-[88vh] flex items-center">
        {/* Lightweight GPU Radial Aurora Backdrop (Zero heavy SVG filter repaints) */}
        <div className="absolute inset-0 overflow-hidden -z-10 bg-slate-50 dark:bg-gray-900 pointer-events-none">
          <div className="absolute -top-24 -left-24 w-[520px] h-[520px] rounded-full bg-[radial-gradient(circle,rgba(192,132,252,0.28)_0%,transparent_70%)]" />
          <div className="absolute top-12 -right-24 w-[480px] h-[480px] rounded-full bg-[radial-gradient(circle,rgba(129,140,248,0.26)_0%,transparent_70%)]" />
          <div className="absolute -bottom-24 left-1/4 w-[480px] h-[480px] rounded-full bg-[radial-gradient(circle,rgba(244,114,182,0.22)_0%,transparent_70%)]" />
        </div>

        <div className="max-w-7xl mx-auto px-4 md:px-6 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center relative z-10">
          <div className="text-left relative">

            {/* High-Visibility Women VIP Pill */}
            <div className="flex flex-wrap items-center gap-2 mb-5">
              <Link
                href="/for-women"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-gradient-to-r from-rose-50 via-pink-50 to-purple-50 dark:from-pink-950/50 dark:to-purple-950/40 text-rose-700 dark:text-pink-300 border border-pink-300/80 dark:border-pink-800 hover:scale-[1.03] transition-transform shadow-sm"
              >
                <Crown size={13} className="text-amber-500 fill-amber-500 shrink-0" />
                <span>Women: Free VIP &amp; Privacy Lock</span>
              </Link>
            </div>

            <h1 className="text-3xl sm:text-5xl md:text-6xl lg:text-7xl font-heading font-black tracking-tighter text-gray-900 dark:text-gray-100 mb-4 leading-[1.05]">
              {t('heroTitlePrefix')} <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600">
                {t('heroTitleGradient')}
              </span>
            </h1>

            <p className="text-base sm:text-lg md:text-xl text-gray-600 dark:text-gray-300 max-w-xl mb-4 sm:mb-5 leading-relaxed font-light">
              {t('heroSub')}
            </p>
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 mb-6 sm:mb-8">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                <ShieldCheck size={13} /> Zero Telemarketer Calls
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
                <CheckCircle size={13} /> Free Mutual-Match Chat
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                <Lock size={13} /> Women-First Safety
              </span>
            </div>

            {/* Interactive Dual-Tab Hero Widget: Instant Signup vs Match Search */}
            <div id="hero-signup-widget" className="bg-white/90 dark:bg-gray-950/90 backdrop-blur-xl border border-gray-200 dark:border-gray-800 rounded-3xl p-5 shadow-2xl mb-8 ring-1 ring-gray-100 dark:ring-gray-800 transition-all">
              
              {/* Live Geo & Curiosity Pulse */}
              <div className="flex items-center justify-between bg-gradient-to-r from-pink-500/10 via-purple-500/10 to-indigo-500/10 dark:from-pink-950/30 dark:to-indigo-950/30 border border-pink-200/60 dark:border-pink-900/40 rounded-2xl px-3.5 py-2 mb-3.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <span className="font-bold text-gray-800 dark:text-gray-200 truncate">
                    {visitorGeo.flag}{' '}
                    {visitorGeo.city && visitorGeo.city.trim().toLowerCase() !== visitorGeo.country.trim().toLowerCase()
                      ? `${visitorGeo.city}, ${visitorGeo.country}`
                      : visitorGeo.country}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-pink-600 to-indigo-600 text-[11px] sm:text-xs shrink-0 pl-2">
                  <span>🛡️ Privacy-First &amp; Zero Spam</span>
                </div>
              </div>

              {/* Tab Selector */}
              <div className="grid grid-cols-2 p-1 bg-gray-100 dark:bg-gray-900 rounded-2xl mb-4 border border-gray-200/60 dark:border-gray-800 gap-1">
                <button
                  type="button"
                  onClick={() => setHeroTab('signup')}
                  className={`py-2.5 sm:py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1.5 min-w-0 select-none ${
                    heroTab === 'signup'
                      ? 'bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white shadow-md'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200/60 dark:hover:bg-gray-800/60'
                  }`}
                >
                  <UserPlus size={14} className="shrink-0" />
                  <span className="truncate">Instant Free Sign Up</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHeroTab('search')}
                  className={`py-2.5 sm:py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1.5 min-w-0 select-none ${
                    heroTab === 'search'
                      ? 'bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white shadow-md'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200/60 dark:hover:bg-gray-800/60'
                  }`}
                >
                  <BrainCircuit size={14} className="shrink-0" />
                  <span className="truncate">Filter Matches First</span>
                </button>
              </div>

              {heroTab === 'signup' ? (
                isLoggedIn ? (
                  <div className="bg-gradient-to-br from-indigo-50/90 via-purple-50/50 to-pink-50/90 dark:from-indigo-950/40 dark:via-gray-900 dark:to-purple-950/40 rounded-3xl p-6 border border-indigo-100 dark:border-indigo-900/40 text-center space-y-4 animate-in fade-in zoom-in-95 duration-200">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/30">
                      <Sparkles size={28} />
                    </div>
                    <div>
                      <h3 className="text-xl font-black text-gray-900 dark:text-white">
                        Welcome Back{userName ? `, ${userName.split(' ')[0]}` : ''}! 🎉
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        You are already signed in to LifePartner AI.
                      </p>
                    </div>
                    <Link href="/dashboard" className="block w-full">
                      <button className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white font-black text-sm hover:opacity-95 active:scale-95 transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer">
                        <span>Go to My Dashboard</span>
                        <ArrowRight size={18} />
                      </button>
                    </Link>
                    <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                      <Link href="/dashboard?tab=matches" className="py-2.5 px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 font-bold hover:text-indigo-600 transition-colors">
                        💘 View Matches
                      </Link>
                      <Link href="/dashboard?tab=connections" className="py-2.5 px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 font-bold hover:text-indigo-600 transition-colors">
                        💬 My Chats
                      </Link>
                    </div>
                  </div>
                ) : signupOtpStep ? (
                  /* OTP Step inside Hero Widget */
                  <form onSubmit={handleInstantVerifyOtp} className="space-y-3.5 animate-in fade-in zoom-in-95 duration-200">
                    <div className="text-center space-y-2">
                      <div className="inline-flex items-center gap-1 px-3 py-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 rounded-full text-[11px] font-bold">
                        <Sparkles size={12} /> Email Verification Sent
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Enter 6-digit code sent to <span className="font-bold text-gray-800 dark:text-gray-200 break-all">{signupForm.email}</span>
                      </p>
                      {(() => {
                        const inbox = getInboxShortcut(signupForm.email);
                        if (!inbox) return null;
                        return (
                          <a
                            href={inbox.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold hover:bg-indigo-100 transition-colors"
                          >
                            {inbox.label} ↗
                          </a>
                        );
                      })()}
                    </div>

                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={signupOtp}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setSignupOtp(cleaned);
                        if (cleaned.length === 6 && !otpLoading) {
                          handleInstantVerifyOtp(undefined, cleaned);
                        }
                      }}
                      placeholder="0 0 0 0 0 0"
                      className="w-full text-center text-2xl font-mono tracking-[0.5em] h-[52px] px-4 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white font-bold focus:outline-none focus:border-indigo-500 shadow-inner"
                      autoFocus
                    />

                    <p className="text-[10px] text-center text-gray-500 dark:text-gray-400 leading-relaxed">
                      Check <strong>Spam/Promotions</strong> if delayed. Code stays valid for 30 minutes.
                    </p>

                    <button
                      type="submit"
                      disabled={otpLoading || signupOtp.length < 6}
                      className="w-full h-12 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white font-black text-sm hover:opacity-95 active:scale-95 transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {otpLoading ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Verifying Code...</span>
                        </>
                      ) : (
                        <>
                          <span>Verify & Start Finding Matches</span>
                          <ArrowRight size={16} />
                        </>
                      )}
                    </button>

                    <div className="flex items-center justify-between text-[11px] pt-1">
                      {resendCooldown > 0 ? (
                        <span className="text-gray-400">Resend in {resendCooldown}s</span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleResendHeroOtp}
                          className="font-bold text-indigo-600 hover:underline"
                        >
                          Resend Code
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSignupOtpStep(false)}
                        className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                      >
                        Edit Details
                      </button>
                    </div>

                    <div className="pt-2 text-center border-t border-gray-100 dark:border-gray-800">
                      <p className="text-[11px] text-gray-400 mb-1.5">Didn&apos;t get email or prefer 1-click?</p>
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        className="inline-flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        <img src="/icons/google.svg" className="w-4 h-4" alt="Google" />
                        <span>Continue with Google instead</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  /* Instant Quick Registration Form */
                  <form onSubmit={handleInstantRegister} className="space-y-3">
                    {/* Prominent Top Gender Toggle so Female Perks are Front & Center */}
                    <div id="hero-gender-selector" className={genderError && !signupForm.gender ? 'rounded-2xl p-2 -m-2 bg-rose-50/70 dark:bg-rose-950/30 ring-2 ring-rose-400 transition-all' : ''}>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                          Your Gender (Profile Owner): {genderError && !signupForm.gender && <span className="text-rose-600 dark:text-rose-400 font-extrabold normal-case ml-1">(Please choose one)</span>}
                        </label>
                        <span className="text-[10px] text-gray-400 dark:text-gray-500 font-medium">Not partner gender</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setGenderError(false);
                            setSignupForm({ ...signupForm, gender: 'Female', looking_for: 'Male' });
                            localStorage.setItem('pendingUserGender', 'Female');
                            growthTracker.trackRegistrationStarted('Female');
                          }}
                          className={`min-h-[44px] py-1.5 px-2 sm:px-3 rounded-xl font-extrabold text-[11px] sm:text-xs flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 border transition-all cursor-pointer ${
                            signupForm.gender === 'Female'
                              ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white border-rose-500 shadow-md ring-2 ring-rose-300 dark:ring-rose-800'
                              : 'bg-pink-50/70 dark:bg-pink-950/30 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800/70 hover:border-pink-400'
                          }`}
                        >
                          <span>👩</span>
                          <span>Woman (Female)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setGenderError(false);
                            setSignupForm({ ...signupForm, gender: 'Male', looking_for: 'Female' });
                            localStorage.setItem('pendingUserGender', 'Male');
                            localStorage.removeItem('pendingPhotoPrivacy');
                            growthTracker.trackRegistrationStarted('Male');
                          }}
                          className={`h-11 px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
                            signupForm.gender === 'Male'
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-md ring-2 ring-indigo-300 dark:ring-indigo-800'
                              : 'bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 hover:border-indigo-400'
                          }`}
                        >
                          <span>👨</span>
                          <span>Man (Male)</span>
                        </button>
                      </div>
                      {signupForm.gender === 'Female' && (
                        <div className="mt-2.5 p-3 rounded-2xl bg-gradient-to-r from-pink-50 via-rose-50 to-purple-50 dark:from-pink-950/50 dark:via-purple-950/40 dark:to-gray-900 border border-pink-200 dark:border-pink-800 text-[11px] text-pink-900 dark:text-pink-200 space-y-2 animate-in fade-in duration-200 shadow-sm">
                          <div className="flex items-start gap-2">
                            <Crown size={15} className="text-amber-500 fill-amber-500 shrink-0 mt-0.5" />
                            <span>
                              <strong>Genuine Women Only:</strong> Free VIP unlimited direct chat unlocks with a real photo &amp; selfie check • Photo-less men cannot message you first • Zero Phone Leaks.
                            </span>
                          </div>
                          {featuredMenPreview.length > 0 && (
                            <div className="pt-1.5 border-t border-pink-200/70 dark:border-pink-800/50 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-pink-300">
                                  Preview: Verified &amp; Multi-Photo Men
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickGender('Female');
                                    setQuickLookingFor('Male');
                                    setHeroTab('search');
                                  }}
                                  className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                                >
                                  Filter Men →
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {featuredMenPreview.map((m: any) => (
                                  <Link
                                    key={m.id}
                                    href={`/profile/${m.id}`}
                                    className="flex items-center gap-1.5 p-1.5 rounded-xl bg-white/85 dark:bg-gray-900/80 border border-pink-100 dark:border-pink-800/60 hover:border-pink-300 transition-all min-w-0"
                                  >
                                    <img
                                      src={m.photoUrl}
                                      alt={m.name || 'Match'}
                                      className="w-7 h-7 rounded-full object-cover shrink-0 border border-pink-200"
                                    />
                                    <div className="min-w-0 leading-tight">
                                      <p className="text-[10px] font-bold text-gray-900 dark:text-white truncate flex items-center gap-0.5">
                                        <span className="truncate">{String(m.name || 'Member').split(' ')[0]}</span>
                                        {m.isVerified && <VerificationBadge size={11} interactive={false} />}
                                      </p>
                                      <p className="text-[9px] text-gray-500 dark:text-gray-400 truncate">
                                        {m.age ? `${m.age}y` : ''} {m.profession || m.location}
                                      </p>
                                    </div>
                                  </Link>
                                ))}
                              </div>
                            </div>
                          )}
                          <label className="flex items-center justify-between gap-2 pt-1.5 border-t border-pink-200/70 dark:border-pink-800/50 cursor-pointer select-none">
                            <span className="font-bold text-rose-800 dark:text-pink-200 flex items-center gap-1.5">
                              <Lock size={12} className="text-rose-600 dark:text-pink-400 shrink-0" />
                              Keep my photos blurred until I accept a match
                            </span>
                            <input
                              type="checkbox"
                              checked={preferBlurredPhotos}
                              onChange={(e) => {
                                const enabled = e.target.checked;
                                setPreferBlurredPhotos(enabled);
                                try {
                                  localStorage.setItem('pendingPhotoPrivacy', enabled ? 'blurred_until_accept' : 'public');
                                } catch (_) {}
                              }}
                              className="w-4 h-4 rounded accent-rose-600 cursor-pointer shrink-0"
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    {/* 1-Click Fast Google Sign-Up for Global Visitors */}
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      className="w-full h-11 flex items-center justify-center gap-2.5 px-4 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-100 font-bold text-xs sm:text-sm shadow-sm hover:shadow transition-all group cursor-pointer min-w-0"
                    >
                      <img src="/icons/google.svg" className="w-4 h-4 shrink-0 group-hover:scale-110 transition-transform" alt="Google" />
                      <span className="truncate">
                        {signupForm.gender === 'Female'
                          ? 'Continue with Google (Claim Free Queen VIP 👑)'
                          : 'Continue with Google (1-Click Instant)'}
                      </span>
                    </button>

                    <div className="relative flex items-center justify-center my-1.5">
                      <div className="border-t border-gray-200 dark:border-gray-800 flex-1"></div>
                      <span className="bg-white dark:bg-gray-950 px-3 text-[10px] text-gray-400 font-bold uppercase tracking-wider whitespace-nowrap shrink-0">or fast email signup</span>
                      <div className="border-t border-gray-200 dark:border-gray-800 flex-1"></div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="flex flex-col">
                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 block mb-1">Your Full Name</label>
                        <input
                          type="text"
                          required
                          value={signupForm.full_name}
                          onChange={(e) => setSignupForm({ ...signupForm, full_name: e.target.value })}
                          placeholder="e.g. Ananya Sharma"
                          className="w-full h-11 px-3.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div className="flex flex-col">
                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 block mb-1">Email Address</label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={signupForm.email}
                          onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })}
                          placeholder="name@gmail.com"
                          className="w-full h-11 px-3.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                        {(() => {
                          const suggested = suggestEmailFix(signupForm.email);
                          if (!suggested) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => setSignupForm(prev => ({ ...prev, email: suggested }))}
                              className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400 hover:underline text-left"
                            >
                              Did you mean <strong>{suggested}</strong>?
                            </button>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-start">
                      <div className="col-span-2 sm:col-span-1 flex flex-col">
                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 block mb-1 leading-tight">Password</label>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={signupForm.password}
                            onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
                            placeholder="Min 6 chars"
                            className="w-full h-11 pl-3.5 pr-10 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                          >
                            {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col">
                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 block mb-1 leading-tight">Age (18+)</label>
                        <input
                          type="number"
                          required
                          min="18"
                          max="99"
                          value={signupForm.age}
                          onChange={(e) => setSignupForm({ ...signupForm, age: e.target.value })}
                          placeholder="e.g. 24"
                          className="w-full h-11 px-3.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div className="flex flex-col">
                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 block mb-1 leading-tight">My Goal</label>
                        <select
                          value={signupForm.intent}
                          onChange={(e) => setSignupForm({ ...signupForm, intent: e.target.value })}
                          className="w-full h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-bold text-gray-800 dark:text-gray-200 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="matrimony">Serious Matrimony</option>
                          <option value="dating">Worldwide Dating</option>
                        </select>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={signupLoading}
                      className={`w-full h-[52px] py-3.5 rounded-2xl text-white font-black text-base hover:opacity-95 hover:scale-[1.01] active:scale-95 transition-all shadow-xl dark:shadow-none flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer ${
                        signupForm.gender === 'Female'
                          ? 'bg-gradient-to-r from-rose-600 via-pink-600 to-purple-600 shadow-pink-200'
                          : 'bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 shadow-indigo-200'
                      }`}
                    >
                      {signupLoading ? (
                        <>
                          <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Creating Account...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {signupForm.gender === 'Female'
                              ? 'Claim Free Queen VIP Account 👑'
                              : 'Create Free Account in 10s 🚀'}
                          </span>
                          <ArrowRight size={18} />
                        </>
                      )}
                    </button>
                    <p className="text-[11px] text-center text-gray-400 dark:text-gray-500 font-medium leading-relaxed">
                      🔒 Free Mutual-Match Chat • Zero Telemarketer Calls •{' '}
                      <Link href="/terms" className="underline hover:text-indigo-500">Terms</Link> &amp;{' '}
                      <Link href="/privacy" className="underline hover:text-indigo-500">Privacy</Link>
                    </p>
                  </form>
                )
              ) : (
                /* Tab 2: Filter Matches Widget */
                <div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mb-4">
                    <div>
                      <label className="text-[11px] font-bold text-gray-500 block mb-1">{t('iAmA')}</label>
                      <select
                        value={quickGender}
                        onChange={(e) => {
                          const g = e.target.value;
                          setQuickGender(g);
                          if (g === 'Female') setQuickLookingFor('Male');
                          else if (g === 'Male') setQuickLookingFor('Female');
                        }}
                        className="w-full h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-bold text-gray-800 dark:text-gray-200 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="">Select</option>
                        <option value="Female">Woman (Female)</option>
                        <option value="Male">Man (Male)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-gray-500 block mb-1">{t('lookingFor')}</label>
                      <select
                        value={quickLookingFor}
                        onChange={(e) => setQuickLookingFor(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-bold text-gray-800 dark:text-gray-200 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="Female">Woman (Female)</option>
                        <option value="Male">Man (Male)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-gray-500 block mb-1">{t('goal')}</label>
                      <select
                        value={quickIntent}
                        onChange={(e) => setQuickIntent(e.target.value as any)}
                        className="w-full h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-bold text-gray-800 dark:text-gray-200 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="matrimony">Serious Matrimony</option>
                        <option value="dating">Intentional Dating</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-gray-500 block mb-1">{t('location')}</label>
                      <select
                        value={quickCountry}
                        onChange={(e) => setQuickCountry(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-bold text-gray-800 dark:text-gray-200 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="Worldwide">Worldwide (190+ Countries)</option>
                        <option value="India">India 🇮🇳</option>
                        <option value="United States">USA &amp; Canada 🇺🇸🇨🇦</option>
                        <option value="United Kingdom">United Kingdom &amp; Europe 🇬🇧🇪🇺</option>
                        <option value="United Arab Emirates">UAE &amp; Gulf 🇦🇪</option>
                        <option value="Australia">Australia 🇦🇺</option>
                        <option value="Singapore">Singapore 🇸🇬</option>
                        <option value="Japan">Japan 🇯🇵</option>
                        <option value="South Korea">South Korea 🇰🇷</option>
                        <option value="Russia">Russia 🇷🇺</option>
                        <option value="Philippines">Philippines 🇵🇭</option>
                        <option value="Indonesia">Indonesia 🇮🇩</option>
                        <option value="Malaysia">Malaysia 🇲🇾</option>
                        <option value="Vietnam">Vietnam 🇻🇳</option>
                        <option value="Brazil">Brazil 🇧🇷</option>
                        <option value="Africa">Africa (Nigeria, Kenya, SA) 🌍</option>
                      </select>
                    </div>
                  </div>

                  <Link 
                    href={isLoggedIn 
                      ? `/dashboard?tab=matches&intent=${quickIntent}&gender=${quickLookingFor}&country=${quickCountry}`
                      : `/register?new=true&intent=${quickIntent}${quickGender ? `&gender=${quickGender}` : ''}&looking_for=${quickLookingFor}&country=${quickCountry}`
                    }
                    onClick={() => {
                      if (quickCountry && quickCountry !== 'Worldwide') {
                        localStorage.setItem('pendingPartnerCountry', normalizeCountryName(quickCountry));
                      }
                    }}
                  >
                    <button className="w-full h-[52px] py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white font-black text-base hover:opacity-95 hover:scale-[1.01] active:scale-95 transition-all shadow-lg shadow-indigo-200 dark:shadow-none flex items-center justify-center gap-2">
                      <span>{t('findMatchesBtn')}</span>
                      <ArrowRight size={18} />
                    </button>
                  </Link>
                </div>
              )}
            </div>

            {/* Honest Verification & Privacy Guarantees */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-bold text-gray-500 dark:text-gray-400 mb-6">
              <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CheckCircle size={14} /> {t('trust100Free')}
              </span>
              <span className="flex items-center gap-1 text-pink-600 dark:text-pink-400 bg-pink-50 dark:bg-pink-950/40 px-2.5 py-0.5 rounded-full border border-pink-200 dark:border-pink-800">
                <Crown size={13} className="shrink-0 text-amber-500 fill-amber-500" /> Free VIP for Women
              </span>
              <span className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                <ShieldCheck size={14} /> {t('trustVerified')}
              </span>
              <span className="flex items-center gap-1 text-purple-600 dark:text-purple-400">
                <Lock size={13} className="shrink-0" /> Blurred-Photo Privacy
              </span>
            </div>

            <div className="rounded-2xl bg-white/80 dark:bg-gray-900/70 border border-gray-200/80 dark:border-gray-800 p-3.5 text-xs text-gray-600 dark:text-gray-300 flex flex-wrap items-center gap-x-4 gap-y-1.5 shadow-sm">
              <span className="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                Transparent Safety Promise:
              </span>
              <span>No sold phone numbers</span>
              <span className="text-gray-300 dark:text-gray-700">•</span>
              <span>Email confirmation is separate from Blue Badge Selfie Verification</span>
              <span className="text-gray-300 dark:text-gray-700">•</span>
              <Link href="/safety" className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
                Read Safety Standards →
              </Link>
            </div>
          </div>

          {/* ORBITAL HERO VISUAL */}
          <div className="relative h-[700px] w-full flex items-center justify-center hidden lg:flex perspective-1000">
            {/* Central Core */}
            <div className="w-64 h-64 bg-indigo-200/40 rounded-full blur-[60px] absolute animate-pulse"></div>

            <div className="w-80 h-80 bg-white/40 backdrop-blur-xl rounded-full flex items-center justify-center relative z-20 p-3 ring-1 ring-white/60 shadow-2xl">
              <div className="w-full h-full rounded-full overflow-hidden relative group border-4 border-white">
                <NextImage
                  src="/images/orbital.jpg"
                  fill
                  sizes="(min-width: 1024px) 320px, 1px"
                  className="object-cover transition-transform duration-1000 group-hover:scale-110"
                  alt="Verified Matrimony and Dating Compatibility Profile on LifePartner AI"
                />

                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-max">
                  <div className="bg-white/90 dark:bg-gray-900/90 backdrop-blur-md border border-white/50 dark:border-gray-700 text-gray-800 dark:text-gray-100 px-6 py-2 rounded-full font-bold shadow-lg flex items-center gap-2">
                    <span className="text-pink-500 animate-pulse">❤️</span> 98% Compatible
                  </div>
                </div>
              </div>
            </div>

            {/* Orbit Rings */}
            <div className="absolute w-[500px] h-[500px] border border-gray-200 dark:border-gray-800/80 rounded-full animate-[spin_40s_linear_infinite]">
              <div className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 w-4 h-4 bg-indigo-500 rounded-full shadow-lg border-2 border-white"></div>
            </div>

            <div className="absolute inset-0 flex items-center justify-center animate-[spin_30s_linear_infinite]">
              <div className="absolute w-16 h-16 bg-white dark:bg-gray-950 rounded-2xl flex items-center justify-center text-pink-500 shadow-xl border border-pink-100" style={{ transform: 'translate(260px) rotate(-90deg)' }}>
                <Heart fill="currentColor" size={24} className="opacity-80" />
              </div>
            </div>

            <div className="absolute inset-0 flex items-center justify-center animate-[spin_35s_linear_infinite_reverse]">
              <div className="absolute w-16 h-16 bg-white dark:bg-gray-950 rounded-2xl flex items-center justify-center text-indigo-500 shadow-xl border border-indigo-100" style={{ transform: 'translate(320px) rotate(10deg)' }}>
                <Bot size={28} />
              </div>
              <div className="absolute w-16 h-16 bg-white dark:bg-gray-950 rounded-2xl flex items-center justify-center text-green-500 shadow-xl border border-green-100" style={{ transform: 'translate(-320px) rotate(-10deg)' }}>
                <Video size={28} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --- VERIFIED COMMUNITY PROFILE SHOWCASE --- */}
      <VerifiedCommunityMarquee />

      {/* --- GLOBAL OVERVIEW & 3-FACT INFOGRAPHIC --- */}
      <GlobalOverviewBanner />

      {/* --- AI MATCHMAKER DEMO SECTION --- */}
      <AnimatedSearchSection />

      {/* --- SNAPS, STORIES & MUSIC FEATURE SHOWCASE --- */}
      <FeatureShowcaseSection />

      {/* --- WOMEN SAFETY & QUEEN VIP PROMISE --- */}
      <WomenSafetyBanner />

      {/* --- HOW LIFE PARTNER GETS CONNECTED WORKFLOW --- */}
      <ConnectionWorkflowSection />



      {/* --- FEATURES GRID --- */}
      <section id="app-features" className="py-32 relative bg-slate-50 dark:bg-gray-900">
        <div className="max-w-7xl mx-auto px-6 relative z-10">
          <div className="text-center mb-20 max-w-3xl mx-auto">
            <p className="text-indigo-600 font-bold tracking-[0.2em] uppercase text-xs mb-4">Privacy-First Matchmaking</p>
            <h2 className="text-4xl md:text-5xl lg:text-6xl font-heading font-bold text-gray-900 dark:text-gray-100 mb-6">Built for Trust, Not Swipe Fatigue.</h2>
            <p className="text-gray-500 dark:text-gray-400 text-lg">Transparent verification, masked personal numbers, and context-aware AI designed for serious life partner discovery.</p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <FeatureCard
              icon={<Bot size={32} className="text-indigo-600" />}
              title="AI Wingman &amp; Smart Search"
              desc="Natural-language partner discovery and thoughtful icebreakers grounded in real profile values and shared goals."
            />
            <FeatureCard
              icon={<MapPin size={32} className="text-pink-600" />}
              title="Privacy-Safe City Discovery"
              desc="Explore compatible matches by city, NRI hub, profession, or community without broadcasting your exact home address."
            />
            <FeatureCard
              icon={<Video size={32} className="text-green-600" />}
              title="Masked HD Audio &amp; Video"
              desc="Talk and video call directly inside LifePartner AI without disclosing your mobile number or WhatsApp handle."
            />
            <FeatureCard
              icon={<Sparkles size={32} className="text-amber-500" />}
              title="Vedic Kundali &amp; Values"
              desc="Combine 36-Guna Vedic compatibility and deep lifestyle preferences to evaluate long-term alignment."
            />
            <FeatureCard
              icon={<Shield size={32} className="text-blue-500" />}
              title="Selfie Verification"
              desc="Free optional live selfie review by our safety team unlocks your Selfie Verified badge — clearly distinct from email confirmation."
            />
            <FeatureCard
              icon={<Lock size={32} className="text-purple-500" />}
              title="Family Biodata &amp; Blur Lock"
              desc="Keep photos blurred until accepted and share read-only family biodata links (?family=1) with parents safely."
            />
          </div>
        </div>
      </section>

      {/* --- MEETUPS SECTION --- */}
      <section id="meet-spots" className="py-24 bg-indigo-900 relative overflow-hidden">
        {/* Background Accents */}
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10 mix-blend-overlay"></div>
        <div className="absolute top-0 right-0 w-[600px] h-[600px] bg-purple-600/20 rounded-full filter blur-[120px] mix-blend-screen pointer-events-none"></div>
        <div className="absolute bottom-0 left-[-100px] w-[500px] h-[500px] bg-indigo-500/20 rounded-full filter blur-[100px] mix-blend-screen pointer-events-none"></div>

        <div className="max-w-7xl mx-auto px-6 relative z-10">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="text-left text-white">
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/20 text-indigo-200 text-xs font-bold uppercase tracking-widest mb-6 backdrop-blur-md">
                <MapPin size={14} className="text-pink-400" /> In Real Life
              </span>
              <h2 className="text-4xl md:text-5xl lg:text-6xl font-heading font-black mb-6 leading-tight">
                Take it offline with <br/>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-400">Meetups</span>
              </h2>
              <p className="text-lg text-indigo-100/80 mb-8 leading-relaxed font-light">
                Tired of endless chatting? Skip the small talk and connect organically at curated local events. From pottery classes to group hikes, discover safe, verified meetups happening near you.
              </p>
              
              <div className="space-y-6 mb-10">
                <div className="flex gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0 border border-white/10">
                    <MapPin className="text-pink-400" size={24} />
                  </div>
                  <div>
                    <h4 className="font-bold text-xl mb-1">Curated Daytime Coffee Meetups</h4>
                    <p className="text-sm text-indigo-200/70">Explore public coffee gatherings and community mixers sorted by city and date.</p>
                  </div>
                </div>
                <div className="flex gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0 border border-white/10">
                    <Users className="text-blue-400" size={24} />
                  </div>
                  <div>
                    <h4 className="font-bold text-xl mb-1">Preview Confirmed Attendees</h4>
                    <p className="text-sm text-indigo-200/70">See verified RSVP profiles before stepping out, with no surprise cold walk-ins.</p>
                  </div>
                </div>
                <div className="flex gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0 border border-white/10">
                    <ShieldCheck className="text-green-400" size={24} />
                  </div>
                  <div>
                    <h4 className="font-bold text-xl mb-1">Women&apos;s Safety Kit &amp; Angel Timer</h4>
                    <p className="text-sm text-indigo-200/70">Schedule in-app meetups with a 45-minute safety check-in, Fake Call exit, and trusted emergency contact alerts.</p>
                  </div>
                </div>
              </div>

              <Link href={isLoggedIn ? '/dashboard?tab=events' : '/register'}>
                <button className="px-8 py-4 rounded-full bg-white text-indigo-900 font-bold hover:bg-gray-100 transition-all shadow-xl hover:scale-105 flex items-center gap-2">
                  <MapPin size={18} />
                  {isLoggedIn ? 'View Events Near You' : 'Explore Events Near You'}
                </button>
              </Link>
            </div>
            
            {/* Real-design Event Cards Preview */}
            <div className="relative">
              <div className="absolute inset-0 bg-gradient-to-tr from-pink-500 to-purple-500 rounded-3xl transform rotate-3 scale-105 opacity-30 blur-lg"></div>
              <div className="relative z-10 space-y-4">

                {/* Header */}
                <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 px-4 py-3 flex justify-between items-center">
                  <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Sparkles size={15} className="text-indigo-500" /> Happening Near You
                  </h3>
                  <span className="text-xs font-bold text-indigo-600 bg-indigo-100 px-2.5 py-1 rounded-full">2 Sample Events</span>
                </div>

                {/* Card 1 — Coffee Meetup */}
                <div className="bg-white dark:bg-gray-900 rounded-[2rem] overflow-hidden border border-gray-100 dark:border-gray-800 shadow-lg hover:shadow-2xl hover:-translate-y-1 transition-all duration-300 flex flex-col relative">
                  {/* Gradient Banner */}
                  <div className="h-28 bg-gradient-to-br from-amber-400 to-orange-400 relative overflow-hidden">
                    <div className="absolute inset-0 opacity-20 mix-blend-overlay" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px,rgba(255,255,255,.8) 1px,transparent 0)', backgroundSize: '16px 16px' }} />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                    <div className="absolute top-3 left-3 right-3 flex justify-between items-start">
                      <div className="inline-block bg-white/20 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-bold text-white uppercase tracking-wider border border-white/20">
                        ☕ Coffee Meetup
                      </div>
                      <div className="bg-black/40 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-bold text-white flex items-center gap-1.5 border border-white/10">
                        <ShieldCheck size={10} className="text-emerald-400" /> Safe Meetup
                      </div>
                    </div>
                  </div>
                  {/* Overlapping Avatar */}
                  <div className="absolute top-[4.5rem] left-5 z-10">
                    <div className="relative">
                      <div className="absolute inset-0 bg-white dark:bg-gray-900 rounded-full scale-110 shadow-sm" />
                      <img src="/images/avatars/user-1.jpg" alt="Local Matchmaking Meetup Host in India"
                        loading="lazy" decoding="async"
                        className="relative w-14 h-14 rounded-full border-2 border-white dark:border-gray-900 object-cover shadow-md bg-gray-100"
                        onError={(e) => { (e.target as HTMLImageElement).src = '/avatar-fallback.svg'; }} />
                    </div>
                  </div>
                  {/* Content */}
                  <div className="pt-10 p-5 flex-1 flex flex-col">
                    <h3 className="text-base font-black text-gray-900 dark:text-white tracking-tight">Weekend Coffee Mingle</h3>
                    <p className="text-[11px] font-medium text-gray-500 mb-3">Example Daytime Meetup • Public Cafe</p>
                    <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 mb-3 space-y-2 border border-gray-100 dark:border-gray-800">
                      <div className="flex items-center gap-2 text-[12px] text-gray-700 dark:text-gray-300">
                        <div className="w-5 h-5 rounded-full bg-indigo-100 flex items-center justify-center shrink-0"><Calendar size={10} className="text-indigo-600" /></div>
                        <span className="font-semibold">Saturday Daytime • 11:00 AM</span>
                      </div>
                      <div className="flex items-center gap-2 text-[12px] text-gray-700 dark:text-gray-300">
                        <div className="w-5 h-5 rounded-full bg-rose-100 flex items-center justify-center shrink-0"><MapPin size={10} className="text-rose-600" /></div>
                        <span className="font-medium">Public Cafe • Banjara Hills</span>
                      </div>
                      <div className="flex items-center gap-2 text-[12px] text-gray-500">
                        <div className="w-5 h-5 rounded-full bg-emerald-100 flex items-center justify-center shrink-0"><ShieldCheck size={10} className="text-emerald-600" /></div>
                        <span>Angel Timer &amp; Safety Kit Enabled</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-gray-100 text-[11px] font-bold text-gray-600">
                        <Users size={11} className="text-indigo-500" /> Verified RSVPs
                      </span>
                      <Link href={isLoggedIn ? '/dashboard?tab=events' : '/register?new=true'} className="px-5 py-2 rounded-full text-xs font-black uppercase tracking-wider bg-gradient-to-r from-amber-400 to-orange-400 text-white shadow-md hover:brightness-110 transition-all">
                        View Events
                      </Link>
                    </div>
                    <div className="flex items-center gap-1 pt-3 mt-3 border-t border-gray-100 dark:border-gray-800">
                      <button
                        type="button"
                        onClick={() => handleShareMatrimony()}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-[11px] font-bold text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                        Share
                      </button>
                      <div className="w-px h-5 bg-gray-200" />
                      <Link
                        href={isLoggedIn ? '/dashboard?tab=events' : '/register?new=true'}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-[11px] font-bold text-gray-500 hover:text-green-600 hover:bg-green-50 transition-colors"
                      >
                        <Calendar size={13} /> RSVP
                      </Link>
                      <div className="w-px h-5 bg-gray-200" />
                      <Link
                        href={isLoggedIn ? '/dashboard?tab=events' : '/register?new=true'}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-[11px] font-bold text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                      >
                        <MapPin size={13} /> Safety Kit
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Card 2 — Community Book & Heritage Mixer (smaller/preview) */}
                <div className="bg-white dark:bg-gray-900 rounded-[2rem] overflow-hidden border border-gray-100 dark:border-gray-800 shadow-md opacity-90 flex flex-col relative">
                  <div className="h-20 bg-gradient-to-br from-rose-500 to-pink-500 relative overflow-hidden">
                    <div className="absolute inset-0 opacity-20 mix-blend-overlay" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px,rgba(255,255,255,.8) 1px,transparent 0)', backgroundSize: '16px 16px' }} />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                    <div className="absolute top-3 left-3 right-3 flex justify-between items-start">
                      <div className="inline-block bg-white/20 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-bold text-white uppercase tracking-wider border border-white/20">
                        ☕ Cultural Mixer
                      </div>
                      <div className="bg-black/40 backdrop-blur-md px-2.5 py-1 rounded-full text-[10px] font-bold text-white flex items-center gap-1.5 border border-white/10">
                        <Lock size={10} className="text-pink-300" /> Women-Safe
                      </div>
                    </div>
                  </div>
                  <div className="absolute top-[3.5rem] left-5 z-10">
                    <div className="relative">
                      <div className="absolute inset-0 bg-white dark:bg-gray-900 rounded-full scale-110 shadow-sm" />
                      <img src="/images/avatars/user-3.jpg" alt="Community Mixer Event Host"
                        loading="lazy" decoding="async"
                        className="relative w-12 h-12 rounded-full border-2 border-white object-cover shadow-md bg-gray-100"
                        onError={(e) => { (e.target as HTMLImageElement).src = '/avatar-fallback.svg'; }} />
                    </div>
                  </div>
                  <div className="pt-8 px-5 pb-4 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-black text-gray-900 dark:text-white">Book &amp; Coffee Matchmaking Mixer</h3>
                      <p className="text-[10px] text-gray-500 flex items-center gap-1 mt-1"><MapPin size={10} /> Gallery Cafe • Public Venue</p>
                    </div>
                    <Link href={isLoggedIn ? '/dashboard?tab=events' : '/register?new=true'} className="shrink-0 px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-md">
                      Explore
                    </Link>
                  </div>
                </div>

              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --- SUCCESS STORIES --- */}
      <section id="safety-pillars" className="py-24 bg-white dark:bg-gray-950 relative border-t border-gray-100 dark:border-gray-800">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <span className="inline-block py-1 px-3 rounded-full bg-pink-100 dark:bg-pink-950/60 text-pink-600 dark:text-pink-300 text-xs font-bold uppercase tracking-wider mb-4">Privacy-First Matrimony</span>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-heading font-black text-gray-900 dark:text-gray-100 mb-4">Built on Selfie-Verified Trust, Privacy &amp; Zero Spam</h2>
            <p className="text-gray-500 dark:text-gray-400 max-w-2xl mx-auto text-sm sm:text-base">No telemarketer harassment, no hidden pay-to-chat walls for mutual matches, and active scam shielding with blurred-photo privacy controls.</p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="p-8 rounded-3xl bg-slate-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800 hover:shadow-xl transition-all">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-6">
                <Lock size={24} />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Masked Contact Information</h3>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                Connect and chat freely through encrypted in-app messaging and HD audio/video calls without disclosing your personal phone number or private social handles.
              </p>
            </div>

            <div className="p-8 rounded-3xl bg-slate-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800 hover:shadow-xl transition-all">
              <div className="w-12 h-12 rounded-2xl bg-pink-500/10 text-pink-600 dark:text-pink-400 flex items-center justify-center mb-6">
                <ShieldCheck size={24} />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">AI Anti-Creep &amp; Scam Shield</h3>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                Real-time screening masks explicit harassment and financial/UPI/crypto scam solicitation while auto-quarantining accounts reported by multiple members.
              </p>
            </div>

            <div className="p-8 rounded-3xl bg-slate-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800 hover:shadow-xl transition-all">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-6">
                <Camera size={24} />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Blurred Photos &amp; Private Snaps</h3>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                Keep profile photos blurred until an interest is accepted, share view-once snaps inside trusted chats, or export a read-only Family Biodata link.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* --- HOW IT WORKS --- */}
      <section id="how-it-works" className="py-24 bg-slate-50 dark:bg-gray-900">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <span className="inline-block py-1 px-3 rounded-full bg-indigo-100 text-indigo-600 text-xs font-bold uppercase tracking-wider mb-4">Simple Process</span>
            <h2 className="text-4xl md:text-5xl font-heading font-black text-gray-900 dark:text-gray-100">How It Works</h2>
          </div>

          <div className="grid md:grid-cols-4 gap-8">
            <StepCard step="01" title="Create Profile" desc="Sign up and build your smart biodata with photo privacy toggles." />
            <StepCard step="02" title="Selfie Verification" desc="Optional free live selfie review unlocks your blue Selfie Verified badge." />
            <StepCard step="03" title="Get Matched" desc="Receive daily curated matches based on your preferences." />
            <StepCard step="04" title="Connect" desc="Chat, video call, and meet your future partner." />
          </div>
        </div>
      </section>

      {/* --- GOOGLE PLAY EARLY ACCESS, MOBILE WEB APP & ANDROID APK SECTION --- */}
      <section id="download-app" className="hide-in-native-app py-24 relative overflow-hidden bg-gradient-to-b from-slate-50 via-purple-50/40 to-white dark:from-gray-900 dark:via-purple-950/20 dark:to-gray-950 border-t border-gray-100 dark:border-gray-800">
        <div className="max-w-7xl mx-auto px-4 md:px-6 relative z-10">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-black uppercase tracking-wider mb-4 shadow-sm">
              <Smartphone size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>Google Play Early Access • Mobile Web &amp; Android</span>
            </div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-heading font-black text-gray-900 dark:text-white tracking-tight mb-4">
              Take LifePartner AI Anywhere
            </h2>
            <p className="text-base sm:text-lg text-gray-600 dark:text-gray-300 leading-relaxed font-light">
              Join our Google Play Early Access program for automatic Play Store updates, use instantly from Chrome or Safari, or install our signed Android APK.
            </p>
          </div>

          {/* Interactive Google Play Early Access Tester Card */}
          <div className="max-w-4xl mx-auto mb-12">
            <GooglePlayTesterCard />
          </div>

          <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto items-stretch">
            {/* 1. Installable Mobile Web App (iOS & Android PWA) */}
            <div className="relative rounded-3xl bg-white dark:bg-gray-900 border-2 border-indigo-500/40 p-6 sm:p-8 shadow-xl hover:shadow-2xl hover:border-indigo-500 transition-all flex flex-col justify-between group">
              <div className="absolute top-4 right-4 bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow-sm">
                Recommended • All Phones
              </div>
              <div>
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white flex items-center justify-center shadow-lg mb-5 group-hover:scale-110 transition-transform">
                  <Sparkles size={24} />
                </div>
                <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1">
                  iPhone, Android &amp; Desktop Web App
                </div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
                  Instant Mobile Web App (PWA)
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-300 mb-5 leading-relaxed">
                  Works immediately inside Chrome or Safari with zero APK sideloading needed — always updated with our latest safety &amp; privacy features.
                </p>
                <div className="space-y-2 mb-6 text-xs text-gray-500 dark:text-gray-400">
                  <div className="flex items-center gap-2">
                    <CheckCircle size={13} className="text-indigo-500 shrink-0" />
                    <span>Works on iOS Safari &amp; Android Chrome instantly</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle size={13} className="text-indigo-500 shrink-0" />
                    <span>Zero storage bloat • Full Family Biodata &amp; selfie verification tools</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle size={13} className="text-indigo-500 shrink-0" />
                    <span>Always runs the newest release automatically</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleInstallWebApp}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:opacity-95 text-white font-black text-xs shadow-md active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone size={16} />
                  <span>Install Web App / Add to Home Screen</span>
                </button>
              </div>
            </div>

            {/* 2. Direct APK Download Card */}
            <div className="relative rounded-3xl bg-white dark:bg-gray-900 border-2 border-purple-500/40 p-6 sm:p-8 shadow-xl hover:shadow-2xl hover:border-purple-500 transition-all flex flex-col justify-between group">
              <div className="absolute top-4 right-4 bg-gradient-to-r from-pink-500 to-rose-500 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow-sm">
                Android • v1.1.3
              </div>
              <div>
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-lg mb-5 group-hover:scale-110 transition-transform">
                  <Smartphone size={24} />
                </div>
                <div className="text-[11px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-1">
                  Android Direct Installer (.apk)
                </div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
                  LifePartner.apk
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-300 mb-5 leading-relaxed">
                  Optional signed installer for Android 8.0+ devices with direct home-screen app launch and live OTA feature sync.
                </p>
                <div className="space-y-2 mb-6 text-xs text-gray-500 dark:text-gray-400">
                  <div className="flex items-center gap-2">
                    <CheckCircle size={13} className="text-emerald-500 shrink-0" />
                    <span>Signed v2 release binary • 6.9 MB</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle size={13} className="text-emerald-500 shrink-0" />
                    <span>Works across Samsung, OnePlus, Xiaomi, Vivo &amp; Pixel</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle size={13} className="text-emerald-500 shrink-0" />
                    <span>Automatic live web-bundle sync on every launch</span>
                  </div>
                </div>
              </div>

              <a
                href="/LifePartner.apk"
                download="LifePartner.apk"
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 text-white font-black text-xs hover:opacity-95 active:scale-95 transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download size={16} />
                <span>Download Android APK (6.9 MB)</span>
              </a>
            </div>
          </div>

          <div className="mt-10 text-center text-xs text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
            <ShieldCheck size={16} className="text-emerald-500" />
            <span>Signed Android Release v1.1.3 • Full feature parity on lifepartnerai.in Web App</span>
          </div>
        </div>
      </section>

      {/* --- WHY #1 FREE MATRIMONY: COMPARISON + VISIBLE FAQ + DIRECTORY --- */}
      <section className="py-20 px-4 bg-white dark:bg-gray-950 border-t border-gray-100 dark:border-gray-900">
        <div className="max-w-6xl mx-auto space-y-16">
          {/* Free Matrimony Comparison Table */}
          <div className="rounded-3xl bg-slate-50 dark:bg-gray-900 border border-slate-200 dark:border-gray-800 p-6 sm:p-10 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
              <div>
                <span className="inline-block py-1 px-3 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold uppercase tracking-wider mb-3">
                  Why Singles Switch
                </span>
                <h2 className="text-2xl sm:text-4xl font-heading font-black text-gray-900 dark:text-white">
                  LifePartner AI vs. Paid Matrimony Sites
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/free-matrimony"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <span>Full Free Matrimony Guide</span>
                  <ArrowRight size={14} />
                </Link>
                <Link
                  href="/kundli-matching"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 text-slate-800 dark:text-slate-200 text-xs font-bold hover:border-indigo-400 transition-colors"
                >
                  <span>Free 36-Guna Kundali</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-gray-800 text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-3 pr-4 font-bold">Matrimony Feature</th>
                    <th className="py-3 px-4 font-extrabold text-emerald-600 dark:text-emerald-400">LifePartner AI (₹0 Free)</th>
                    <th className="py-3 pl-4 font-bold text-slate-500">Legacy Paid Portals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-gray-800">
                  {MATRIMONY_COMPARISON_ROWS.map((row) => (
                    <tr key={row.feature}>
                      <td className="py-3.5 pr-4 font-semibold text-gray-800 dark:text-gray-200">{row.feature}</td>
                      <td className="py-3.5 px-4 font-bold text-emerald-700 dark:text-emerald-300">
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle size={15} className="shrink-0" />
                          {row.lifepartner}
                        </span>
                      </td>
                      <td className="py-3.5 pl-4 text-gray-500 dark:text-gray-400">{row.traditional}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Visible FAQ Section (Synced 1:1 with JSON-LD FAQPage Schema) */}
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-8">
              <span className="inline-block py-1 px-3 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold uppercase tracking-wider mb-3">
                Frequently Asked Questions
              </span>
              <h2 className="text-2xl sm:text-4xl font-heading font-black text-gray-900 dark:text-white">
                Free Matrimony &amp; Privacy Questions Answered
              </h2>
            </div>

            <div className="space-y-3">
              {HOME_FAQS.map((faq) => (
                <details
                  key={faq.question}
                  className="group rounded-2xl bg-slate-50 dark:bg-gray-900 border border-slate-200 dark:border-gray-800 p-5 open:border-indigo-400 dark:open:border-indigo-700 transition-colors"
                >
                  <summary className="cursor-pointer list-none flex items-center justify-between gap-4 font-bold text-base text-gray-900 dark:text-white">
                    <span>{faq.question}</span>
                    <span className="text-indigo-600 dark:text-indigo-400 text-lg font-black shrink-0 group-open:rotate-45 transition-transform">+</span>
                  </summary>
                  <p className="mt-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>

          {/* Popular Free Matrimony Links Strip */}
          <div className="rounded-3xl bg-gradient-to-br from-indigo-50/80 via-white to-rose-50/70 dark:from-gray-900 dark:via-gray-950 dark:to-gray-900 border border-slate-200 dark:border-gray-800 p-6 sm:p-8">
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 dark:text-white mb-4">
              Explore Verified Free Matrimony Hubs
            </h2>
            <div className="flex flex-wrap gap-2.5 text-xs font-bold">
              {[
                { label: '#1 Free Matrimony App', href: '/free-matrimony' },
                { label: 'Free 36-Guna Kundali Matching', href: '/kundli-matching' },
                { label: 'Free Matrimony India', href: '/india' },
                { label: 'Women Free VIP & Privacy', href: '/for-women' },
                { label: 'Telugu Free Matrimony', href: '/matrimony/intent/telugu-matrimony-free-chat' },
                { label: 'Tamil Free Matrimony', href: '/matrimony/intent/tamil-matrimony-free-chat' },
                { label: 'Hindi Free Matrimony', href: '/matrimony/intent/hindi-matrimony-free-chat' },
                { label: 'Kannada Free Matrimony', href: '/matrimony/intent/kannada-matrimony-free-chat' },
                { label: 'NRI Free Matrimony', href: '/international-matrimony-platform' },
                { label: 'Hyderabad Matrimony', href: '/matrimony/location/hyderabad' },
                { label: 'Bangalore Matrimony', href: '/matrimony/location/bangalore' },
                { label: 'Full Matrimony Directory →', href: '/matrimony' },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="px-3.5 py-2 rounded-full bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors shadow-xs"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* --- CALL TO ACTION --- */}
      <section className="py-32 relative overflow-hidden px-4">
        <div className="max-w-6xl mx-auto bg-gradient-to-br from-indigo-900 via-purple-900 to-indigo-900 rounded-[3rem] relative overflow-hidden shadow-2xl">
          {/* Background Texture */}
          <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10"></div>
          <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-purple-500/30 rounded-full filter blur-[100px]"></div>

          <div className="text-center py-20 px-6 relative z-10">
            <h2 className="text-4xl sm:text-5xl md:text-7xl font-bold text-white mb-8 tracking-tight">Ready for <br />Privacy-First Matrimony?</h2>
            <p className="text-indigo-200 text-xl mb-12 max-w-2xl mx-auto">Join for free, control who sees your photos, get selfie-verified, and chat without telemarketer spam.</p>

            <Link
              href="/register?new=true"
              className="group relative inline-flex items-center justify-center px-12 py-6 rounded-full bg-white dark:bg-gray-900 border border-transparent dark:border-indigo-400/40 text-indigo-900 dark:text-white font-bold text-xl overflow-hidden transition-all hover:scale-105 hover:shadow-[0_0_50px_rgba(255,255,255,0.3)]"
            >
              <span className="relative z-10">Create Free Account</span>
            </Link>
            <p className="mt-8 text-sm text-indigo-300 font-medium tracking-wide uppercase">Zero telemarketer calls • Free mutual-match chat</p>
          </div>
        </div>
      </section>

      <GoogleGenderModal
        open={showGoogleGenderModal}
        onClose={() => setShowGoogleGenderModal(false)}
        onSelectGender={(chosen) => {
          setShowGoogleGenderModal(false);
          launchGoogleOAuthWithGender(chosen);
        }}
      />
      <FloatingMobileSignupBar onSignupClick={() => {
        const el = document.getElementById('hero-signup-widget');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }} />
      <Footer />
    </div>
  );
}

function FeatureCard({ icon, title, desc }: { icon: any, title: string, desc: string }) {
  return (
    <div className="glass-card p-10 rounded-[2rem] transition-all duration-500 group cursor-pointer bg-white dark:bg-gray-950 relative overflow-hidden hover:shadow-xl border border-gray-100 dark:border-gray-800">
      <div className="absolute top-0 left-0 w-1.5 h-0 bg-gradient-to-b from-indigo-500 to-purple-500 group-hover:h-full transition-all duration-500"></div>
      <div className="mb-8 p-5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 w-fit group-hover:bg-white dark:group-hover:bg-gray-900 group-hover:shadow-md transition-all duration-300">
        {icon}
      </div>
      <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{title}</h3>
      <p className="text-gray-500 dark:text-gray-400 leading-relaxed font-medium">
        {desc}
      </p>
    </div>
  )
}

function StepCard({ step, title, desc }: { step: string, title: string, desc: string }) {
  return (
    <div className="text-center p-6 rounded-3xl bg-white dark:bg-gray-950 border border-gray-100 dark:border-gray-800 shadow-sm hover:shadow-xl transition-all hover:-translate-y-2">
      <div className="text-6xl font-black text-indigo-100 mb-4">{step}</div>
      <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">{title}</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400 dark:text-gray-500">{desc}</p>
    </div>
  )
}
