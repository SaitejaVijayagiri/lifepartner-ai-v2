'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Sparkles, Menu, X, ArrowRight, User, Moon, Sun } from 'lucide-react';
import VerificationBadge from './VerificationBadge';
import { useSocket } from '../context/SocketContext';
import { useTheme } from 'next-themes';

import LanguageSelector from './LanguageSelector';
import { useLanguage } from '@/context/LanguageContext';
import { Smartphone, Download } from 'lucide-react';
import DownloadAppModal from './DownloadAppModal';

export default function Navbar() {
    const [isScrolled, setIsScrolled] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
    const [mounted, setMounted] = useState(false);
    const { theme, resolvedTheme, setTheme } = useTheme();
    const isDark = mounted && (resolvedTheme === 'dark' || theme === 'dark');
    const { t } = useLanguage();

    const [user, setUser] = useState<any>(null);
    const { publicStats } = useSocket();

    useEffect(() => {
        setMounted(true);
        const handleScroll = () => {
            setIsScrolled(window.scrollY > 20);
        };
        window.addEventListener('scroll', handleScroll);

        const checkAuth = () => {
            try {
                const userData = localStorage.getItem('user');
                if (userData) {
                    setUser(JSON.parse(userData));
                }
            } catch (e) { console.error(e); }
        };
        checkAuth();
        window.addEventListener('storage', checkAuth);

        return () => {
            window.removeEventListener('scroll', handleScroll);
            window.removeEventListener('storage', checkAuth);
        };
    }, []);

    return (
        <nav className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 pt-[env(safe-area-inset-top,0px)] ${isScrolled || isMobileMenuOpen ? 'bg-white/85 dark:bg-gray-950/85 backdrop-blur-2xl border-b border-gray-100/80 dark:border-gray-800/80 shadow-sm' : 'bg-transparent'
            }`}>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between pl-[max(1rem,calc(env(safe-area-inset-left,0px)+1rem))] pr-[max(1rem,calc(env(safe-area-inset-right,0px)+1rem))]">
                {/* Logo */}
                <Link href="/" className="flex items-center gap-2.5 group shrink-0">
                    <div className="w-10 h-10 rounded-xl overflow-hidden shadow-md shadow-purple-500/20 group-hover:scale-105 transition-transform duration-300 border border-purple-500/30 flex items-center justify-center bg-gray-950">
                        <img src="/images/navbar-logo.png" alt="LifePartner AI Logo" width={40} height={40} decoding="async" className="w-full h-full object-cover" />
                    </div>
                    <span className="text-xl sm:text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-700 via-purple-700 to-pink-600 tracking-tight">
                        LifePartner AI
                    </span>
                </Link>

                {/* Compact Navigation for Standard Laptops/Tablets (lg: 1024px-1279px) */}
                <div className="hidden lg:flex xl:hidden space-x-5 items-center">
                    <Link
                        href="/#app-features"
                        className="text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 transition-colors tracking-wide"
                    >
                        {t('navFeatures')}
                    </Link>
                    <Link
                        href="/#stories-snaps-music"
                        className="text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 transition-colors tracking-wide flex items-center gap-1"
                    >
                        {t('navStories')} <span className="bg-pink-100 dark:bg-pink-950 text-pink-600 dark:text-pink-400 text-[10px] px-1.5 py-0.5 rounded font-bold uppercase">Snaps</span>
                    </Link>
                    <Link
                        href="/for-women"
                        className="text-sm font-semibold text-pink-600 dark:text-pink-400 hover:text-pink-700 transition-colors tracking-wide flex items-center gap-1"
                    >
                        <span>For Women</span> <span className="bg-pink-100 dark:bg-pink-950 text-pink-700 dark:text-pink-300 text-[10px] px-1.5 py-0.5 rounded font-bold uppercase">👑 VIP Free</span>
                    </Link>
                </div>

                {/* Full Desktop Navigation (xl: 1280px+) */}
                <div className="hidden xl:flex space-x-4 2xl:space-x-7 items-center whitespace-nowrap">
                    <Link
                        href="/#app-features"
                        className="text-xs 2xl:text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 transition-colors tracking-wide whitespace-nowrap"
                    >
                        {t('navFeatures')}
                    </Link>
                    <Link
                        href="/#stories-snaps-music"
                        className="text-xs 2xl:text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 transition-colors tracking-wide flex items-center gap-1 whitespace-nowrap"
                    >
                        {t('navStories')} <span className="hidden 2xl:inline-block bg-pink-100 dark:bg-pink-950 text-pink-600 dark:text-pink-400 text-[10px] px-1.5 py-0.5 rounded font-bold uppercase">Snaps</span>
                    </Link>
                    <Link
                        href="/#how-life-partner-connects"
                        className="text-xs 2xl:text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 transition-colors tracking-wide whitespace-nowrap"
                    >
                        {t('navWorkflow')}
                    </Link>
                    <Link href="/blog" className="text-xs 2xl:text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 transition-colors tracking-wide flex items-center gap-1 whitespace-nowrap">
                        {t('navBlog')} <span className="hidden 2xl:inline-block bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 text-[10px] px-1.5 py-0.5 rounded font-bold uppercase">Guides</span>
                    </Link>
                    <Link href="/for-women" className="text-xs 2xl:text-sm font-semibold text-pink-600 dark:text-pink-400 hover:text-pink-700 transition-colors tracking-wide flex items-center gap-1 whitespace-nowrap">
                        <span>For Women</span> <span className="bg-pink-100 dark:bg-pink-950 text-pink-700 dark:text-pink-300 text-[10px] px-1.5 py-0.5 rounded font-bold uppercase">👑 VIP Free</span>
                    </Link>
                </div>

                {/* Desktop Actions + Language Selector + Download App */}
                <div className="hidden lg:flex items-center gap-2 xl:gap-2.5 shrink-0 whitespace-nowrap">
                    <button
                        onClick={() => setIsDownloadModalOpen(true)}
                        className="hide-in-native-app hidden 2xl:flex px-3.5 py-2 text-xs font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/70 border border-purple-200 dark:border-purple-800 rounded-full hover:bg-purple-100 dark:hover:bg-purple-900 transition-all items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                    >
                        <Smartphone size={14} className="text-purple-600 dark:text-purple-400" />
                        <span>Download App</span>
                    </button>
                    <LanguageSelector />
                    {user ? (
                        <Link href="/dashboard" className="flex items-center gap-2.5 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 pl-2 pr-4 py-1.5 rounded-full shadow-sm hover:shadow-md transition-all">
                            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold overflow-hidden shrink-0">
                                {user.avatar_url ? (
                                    <img src={user.avatar_url} alt={user.full_name || user.name || 'Profile'} className="w-full h-full object-cover" onError={(e) => {
                                        const target = e.target as HTMLImageElement;
                                        target.onerror = () => { target.onerror = null; target.src = '/avatar-fallback.svg'; };
                                        target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(user.full_name || user.name || 'User')}`;
                                    }} />
                                ) : (
                                    <User size={16} />
                                )}
                            </div>
                            <div className="flex flex-col text-left">
                                <span className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1">
                                    {(user.full_name || user.name || 'Dashboard').split(' ')[0]}
                                    {Boolean(user.isIdVerified ?? user.isVerified) && <VerificationBadge size={13} interactive={false} />}
                                </span>
                            </div>
                        </Link>
                    ) : (
                        <>
                            <Link href="/login" className="text-sm font-bold text-gray-700 dark:text-gray-300 hover:text-indigo-600 transition-colors px-2 py-1">
                                {t('navLogin')}
                            </Link>
                            <Link href="/register?new=true">
                                <button className="group relative px-5 py-2 font-bold text-white rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 shadow-md hover:shadow-indigo-500/30 transition-all active:scale-95">
                                    <span className="relative flex items-center gap-1.5 text-xs uppercase tracking-wide">
                                        {t('navGetStarted')} <ArrowRight size={14} />
                                    </span>
                                </button>
                            </Link>
                        </>
                    )}
                </div>

                {/* Mobile / Tablet Controls (< lg: Hamburger Menu + Quick Actions) */}
                <div className="lg:hidden flex items-center gap-2">
                    {user ? (
                        <Link href="/dashboard" className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-1.5 pr-2.5 rounded-full text-xs font-bold">
                            <div className="w-7 h-7 rounded-full bg-indigo-100 overflow-hidden flex items-center justify-center">
                                {user.avatar_url ? (
                                    <img
                                        src={user.avatar_url}
                                        alt={user.full_name || user.name || 'Profile'}
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).src = '/avatar-fallback.svg';
                                        }}
                                    />
                                ) : (
                                    <User size={14} />
                                )}
                            </div>
                            <span className="hidden sm:inline-flex items-center gap-1 text-xs text-gray-800 dark:text-gray-200">
                                {(user.full_name || user.name || 'Dashboard').split(' ')[0]}
                                {Boolean(user.isIdVerified ?? user.isVerified) && <VerificationBadge size={12} interactive={false} />}
                            </span>
                        </Link>
                    ) : (
                        <Link href="/register?new=true" className="hidden sm:inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold text-white rounded-full bg-gradient-to-r from-indigo-600 to-purple-600">
                            <span>{t('navGetStarted')}</span>
                        </Link>
                    )}
                    <button
                        type="button"
                        onClick={() => setTheme(isDark ? 'light' : 'dark')}
                        className="p-2 text-gray-700 dark:text-gray-200 hover:text-indigo-600 transition-colors rounded-xl bg-gray-100/80 dark:bg-gray-900 border border-gray-200/60 dark:border-gray-800 active:scale-95"
                        title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                        aria-label="Toggle dark mode"
                    >
                        {isDark ? <Sun size={20} className="text-amber-400" /> : <Moon size={20} />}
                    </button>
                    <button
                        className="p-2 text-gray-700 dark:text-gray-200 hover:text-indigo-600 transition-colors rounded-xl bg-gray-100/80 dark:bg-gray-900 border border-gray-200/60 dark:border-gray-800"
                        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                        aria-label="Toggle menu"
                    >
                        {isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
                    </button>
                </div>
            </div>

            {/* Mobile Menu Drawer (Scrollable & Complete Links) */}
            {isMobileMenuOpen && (
                <div className="lg:hidden absolute top-full left-0 w-full max-h-[calc(100dvh-5rem)] overflow-y-auto bg-white dark:bg-gray-950 border-b border-gray-100 dark:border-gray-800 shadow-2xl animate-in slide-in-from-top-5 duration-200 z-50 pb-[env(safe-area-inset-bottom,0px)]">
                    <div className="px-5 py-5 flex flex-col gap-3">
                        {/* Theme Toggle & Language Selector in Drawer */}
                        <div className="flex flex-col gap-3 bg-gray-50 dark:bg-gray-900 p-3 rounded-2xl border border-gray-100 dark:border-gray-800">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Appearance</span>
                                <button
                                    onClick={() => setTheme(isDark ? 'light' : 'dark')}
                                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 text-xs font-bold text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 flex items-center gap-1.5 shrink-0"
                                    aria-label="Toggle theme"
                                >
                                    {isDark ? <Sun size={14} /> : <Moon size={14} />}
                                    <span>{isDark ? 'Light' : 'Dark'}</span>
                                </button>
                            </div>
                            <div className="w-full overflow-hidden">
                                <LanguageSelector isMobile={true} />
                            </div>
                        </div>
                        <hr className="border-gray-100 dark:border-gray-800 my-1" />

                        <div className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider px-1">
                            Navigation & Features
                        </div>

                        <Link
                            href="/#app-features"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            {t('navFeatures')}
                        </Link>
                        <Link
                            href="/#stories-snaps-music"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 flex items-center justify-between px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            <span>{t('navStories')}</span>
                            <span className="bg-pink-100 dark:bg-pink-950 text-pink-600 dark:text-pink-400 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase border border-pink-200 dark:border-pink-800">Snaps & Music</span>
                        </Link>
                        <Link
                            href="/#how-life-partner-connects"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            {t('navWorkflow')}
                        </Link>
                        <Link
                            href="/#meet-spots"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 flex items-center justify-between px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            <span>Offline Meetups</span>
                            <span className="bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase border border-indigo-200 dark:border-indigo-800">📍 Real Life</span>
                        </Link>
                        <Link
                            href="/safety"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 flex items-center justify-between px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            <span>Safety &amp; Verification</span>
                            <span className="bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase border border-emerald-200 dark:border-emerald-800">🛡️ Protected</span>
                        </Link>
                        <Link
                            href="/for-women"
                            className="text-base font-semibold text-pink-600 dark:text-pink-400 hover:text-pink-700 flex items-center justify-between px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            <span className="flex items-center gap-1.5 font-bold">
                                <span>For Women (VIP Free)</span>
                            </span>
                            <span className="bg-pink-100 dark:bg-pink-950 text-pink-600 dark:text-pink-400 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase border border-pink-200 dark:border-pink-800">👑 Queen VIP</span>
                        </Link>

                        <hr className="border-gray-100 dark:border-gray-800 my-1" />

                        <div className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider px-1">
                            Company & Community
                        </div>

                        <Link
                            href="/about"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 flex items-center justify-between px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            <span>About & Founder Story</span>
                            <span className="bg-purple-100 dark:bg-purple-950 text-purple-600 dark:text-purple-400 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase border border-purple-200 dark:border-purple-800">✨ Founder</span>
                        </Link>
                        <Link
                            href="/blog"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 flex items-center justify-between px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            <span>{t('navBlog')}</span>
                            <span className="bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase border border-rose-200 dark:border-rose-800">📚 Articles</span>
                        </Link>
                        <Link
                            href="/community"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            {t('navCommunity')}
                        </Link>
                        <Link
                            href="/contact"
                            className="text-base font-semibold text-gray-800 dark:text-gray-200 hover:text-indigo-600 px-1 py-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            Contact & Support
                        </Link>

                        <button
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                setIsDownloadModalOpen(true);
                            }}
                            className="hide-in-native-app w-full py-3.5 px-4 rounded-xl bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold text-sm flex items-center justify-center gap-2 border border-purple-200 dark:border-purple-800"
                        >
                            <Smartphone size={18} className="text-purple-600 dark:text-purple-400" />
                            <span>Download Mobile App (APK / PWA)</span>
                        </button>

                        <hr className="border-gray-100 dark:border-gray-800 my-1" />

                        {/* Account Actions */}
                        {user ? (
                            <Link href="/dashboard" onClick={() => setIsMobileMenuOpen(false)}>
                                <button className="w-full py-3.5 font-bold text-white rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 shadow-lg active:scale-95 transition-all text-center">
                                    Go to Dashboard
                                </button>
                            </Link>
                        ) : (
                            <div className="flex flex-col gap-3 pt-1 pb-4">
                                <Link
                                    href="/login"
                                    className="w-full py-3 text-center text-base font-bold text-gray-800 dark:text-gray-200 bg-gray-100 dark:bg-gray-900 rounded-xl hover:bg-gray-200 transition-colors"
                                    onClick={() => setIsMobileMenuOpen(false)}
                                >
                                    {t('navLogin')}
                                </Link>
                                <Link href="/register?new=true" onClick={() => setIsMobileMenuOpen(false)}>
                                    <button className="w-full py-3.5 font-bold text-white rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2">
                                        <span>{t('navGetStarted')}</span>
                                        <ArrowRight size={16} />
                                    </button>
                                </Link>
                            </div>
                        )}
                    </div>
                </div>
            )}
            <DownloadAppModal isOpen={isDownloadModalOpen} onClose={() => setIsDownloadModalOpen(false)} />
        </nav>
    );
}
