'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Play, Crown, X, CheckCircle2, ShieldCheck, Coins, MessageCircle } from 'lucide-react';
import { grantMediaUnlockReward } from '@/lib/adRewards';
import { useToast } from '@/components/ui/Toast';
import { isNativePlatform } from '@/lib/notifications';
import GoogleAdBanner from './GoogleAdBanner';

export type AdRewardType = 'media_pass' | 'coins' | 'direct_message';

interface RewardedAdModalProps {
    isOpen: boolean;
    onClose: () => void;
    onUnlocked: () => void;
    partnerName?: string;
    songTitle?: string;
    rewardType?: AdRewardType;
    rewardTitle?: string;
    rewardDescription?: string;
}

const SPONSOR_VIDEO_URL = process.env.NEXT_PUBLIC_SPONSOR_VIDEO_URL || '/videos/sponsor-ad.mp4';

export default function RewardedAdModal({
    isOpen,
    onClose,
    onUnlocked,
    partnerName = 'your match',
    songTitle = 'Full Video Song',
    rewardType = 'media_pass',
    rewardTitle,
    rewardDescription
}: RewardedAdModalProps) {
    const [isPlayingAd, setIsPlayingAd] = useState(false);
    const [secondsLeft, setSecondsLeft] = useState(12);
    const [videoFailed, setVideoFailed] = useState(false);
    const toast = useToast();
    const isNativeApp = typeof window !== 'undefined' && isNativePlatform();

    useEffect(() => {
        if (!isOpen) {
            setIsPlayingAd(false);
            setSecondsLeft(12);
            setVideoFailed(false);
        }
    }, [isOpen]);

    const completeReward = React.useCallback(() => {
        if (rewardType === 'media_pass') {
            grantMediaUnlockReward(45);
            toast.success('🎉 Full Video & Music Unlocked for 45 Minutes!');
        } else if (rewardType === 'coins') {
            toast.success('🪙 Ad completed! Claiming your +15 Free Coins...');
        } else if (rewardType === 'direct_message') {
            toast.success('💬 Ad completed! +1 Free Direct Message unlocked!');
        }
        setIsPlayingAd(false);
        onUnlocked();
        onClose();
    }, [rewardType, toast, onUnlocked, onClose]);

    // Keep latest callbacks in refs so parent re-renders never delete window.onNativeAd* mid-ad
    const completeRewardRef = useRef(completeReward);
    completeRewardRef.current = completeReward;
    const toastRef = useRef(toast);
    toastRef.current = toast;

    // Register Native Android Bridge Callbacks ONLY while this modal instance is actively open
    // (Prevents closed ChatSharedMediaCard modals from hijacking window.onNativeAdFallback!)
    useEffect(() => {
        if (!isOpen || typeof window === 'undefined') return;

        (window as any).onNativeAdRewardEarned = () => {
            completeRewardRef.current();
        };

        (window as any).onNativeAdFallback = () => {
            // Fall back to in-modal sponsor spotlight countdown when AdMob isn't ready
            setSecondsLeft(12);
            setIsPlayingAd(true);
        };

        (window as any).onNativeAdDismissed = () => {
            setIsPlayingAd(false);
            toastRef.current.info('Please watch the full ad to claim your free reward.');
        };

        return () => {
            delete (window as any).onNativeAdRewardEarned;
            delete (window as any).onNativeAdFallback;
            delete (window as any).onNativeAdDismissed;
        };
    }, [isOpen]);

    // Countdown timer for Web / In-Modal Sponsor Fallback
    useEffect(() => {
        if (!isOpen) return;
        let timer: NodeJS.Timeout | null = null;
        if (isPlayingAd && secondsLeft > 0) {
            timer = setTimeout(() => {
                setSecondsLeft(prev => prev - 1);
            }, 1000);
        } else if (isPlayingAd && secondsLeft === 0) {
            completeReward();
        }

        return () => {
            if (timer) clearTimeout(timer);
        };
    }, [isOpen, isPlayingAd, secondsLeft, completeReward]);

    useEffect(() => {
        if (!isOpen || isPlayingAd) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, isPlayingAd, onClose]);

    if (!isOpen || typeof document === 'undefined') return null;

    const handleStartAd = () => {
        // 1. Try Native Android AdMob Rewarded Video first
        const bridge = typeof window !== 'undefined' ? (window as any).AndroidBridge : null;
        if (bridge?.showRewardedVideoAd) {
            try {
                const isReady = typeof bridge.isRewardedAdReady === 'function' ? Boolean(bridge.isRewardedAdReady()) : true;
                bridge.showRewardedVideoAd();
                if (isReady) {
                    return;
                }
                // Not ready yet: let native retry loading and immediately show the 12s sponsor video fallback
            } catch (_) {}
        }

        // 2. Fall back to Web / In-Modal Sponsor Spotlight
        setSecondsLeft(12);
        setIsPlayingAd(true);
    };

    const defaultTitle =
        rewardType === 'coins'
            ? 'Earn +15 Free Coins'
            : rewardType === 'direct_message'
                ? 'Unlock +1 Free Direct Message'
                : 'Unlock Full Video & Music';

    const defaultDesc =
        rewardType === 'coins'
            ? 'Watch a quick 12-second sponsor spotlight to add 15 Coins toward Profile Boosts & Virtual Gifts.'
            : rewardType === 'direct_message'
                ? `Watch a quick 12-second sponsor spotlight to send a direct message to ${partnerName} right now!`
                : `Stream full 4–5 minute HD songs and videos with ${partnerName} without 30-second cutoffs!`;

    const HeaderIcon = rewardType === 'coins' ? Coins : rewardType === 'direct_message' ? MessageCircle : Play;

    return createPortal(
        <div
            className="fixed inset-0 z-[100050] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
            onClick={(e) => {
                e.stopPropagation();
                if (!isPlayingAd && e.target === e.currentTarget) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="rewarded-ad-title"
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto no-scrollbar bg-gradient-to-b from-slate-900 via-gray-900 to-slate-950 text-white rounded-3xl border border-indigo-500/30 shadow-2xl p-5 sm:p-6 space-y-5"
            >

                {/* Close Button */}
                {!isPlayingAd && (
                    <button
                        type="button"
                        aria-label="Close modal"
                        onClick={(e) => {
                            e.stopPropagation();
                            onClose();
                        }}
                        className="absolute top-4 right-4 h-9 w-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                        title="Close"
                    >
                        <X size={18} />
                    </button>
                )}

                {!isPlayingAd ? (
                    <>
                        <div className="text-center space-y-2 pt-2">
                            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-pink-500 to-indigo-600 shadow-lg shadow-pink-500/30 text-white mb-1">
                                <HeaderIcon size={28} fill={rewardType === 'media_pass' ? 'currentColor' : 'none'} className={rewardType === 'media_pass' ? 'ml-1' : ''} />
                            </div>
                            <h3 id="rewarded-ad-title" className="text-xl font-black tracking-tight text-white">
                                {rewardTitle || defaultTitle}
                            </h3>
                            <p className="text-xs sm:text-sm text-slate-300 max-w-xs mx-auto leading-relaxed">
                                {rewardDescription || defaultDesc}
                            </p>
                        </div>

                        {/* Perks Box */}
                        <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                            {rewardType === 'coins' ? (
                                <>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Instant +15 Coins credited to your wallet</span>
                                    </div>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Use coins for 30m Profile Boosts &amp; Virtual Gifts</span>
                                    </div>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Watch up to 5 reward ads every day (75 Coins/day)</span>
                                    </div>
                                </>
                            ) : rewardType === 'direct_message' ? (
                                <>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Instant +1 Direct Message credit unlocked</span>
                                    </div>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Stand out directly in {partnerName}&apos;s inbox</span>
                                    </div>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>100% Free — up to 3 bonus DMs per day</span>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Full-length songs &amp; HD video player ({songTitle})</span>
                                    </div>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Synchronized playback in chat with {partnerName}</span>
                                    </div>
                                    <div className="flex items-center gap-2.5 text-xs text-slate-200">
                                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                        <span>Uninterrupted 45-minute listening &amp; video pass</span>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Action Buttons */}
                        <div className="space-y-2.5 pt-1">
                            <button
                                onClick={handleStartAd}
                                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-indigo-600 hover:from-pink-600 hover:to-indigo-700 text-white font-extrabold text-sm shadow-xl shadow-pink-500/25 transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                            >
                                <Play size={18} fill="currentColor" />
                                <span>Watch 12s Sponsor Video (Free)</span>
                            </button>

                            {!isNativeApp && (
                                <button
                                    onClick={() => {
                                        onClose();
                                        if (typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard')) {
                                            window.dispatchEvent(new CustomEvent('open_premium_store'));
                                        } else {
                                            window.location.href = '/dashboard?action=open_premium';
                                        }
                                    }}
                                    className="w-full py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/15 text-amber-300 hover:text-amber-200 font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <Crown size={15} />
                                    <span>Upgrade to VIP (Always Ad-Free &amp; Unlimited)</span>
                                </button>
                            )}
                        </div>

                        <p className="text-[10px] text-center text-slate-400">
                            100% Opt-In • Ad plays only when you choose to unlock
                        </p>
                    </>
                ) : (
                    /* In-Modal Sponsor Video / Web AdSense Countdown */
                    <div className="space-y-4 py-2 text-center animate-in fade-in duration-300">
                        <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-indigo-500/30 flex flex-col items-center justify-center">
                            {SPONSOR_VIDEO_URL && !videoFailed ? (
                                <>
                                    <video
                                        src={SPONSOR_VIDEO_URL}
                                        autoPlay
                                        playsInline
                                        muted
                                        loop
                                        preload="auto"
                                        onError={() => setVideoFailed(true)}
                                        className="w-full h-full object-cover"
                                    />
                                    {!isNativeApp && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onClose();
                                                if (typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard')) {
                                                    window.dispatchEvent(new CustomEvent('open_premium_store'));
                                                } else {
                                                    window.location.href = '/dashboard?action=open_premium';
                                                }
                                            }}
                                            className="absolute top-2.5 right-2.5 z-10 px-2.5 py-1 rounded-full bg-amber-400/95 hover:bg-amber-300 text-slate-950 text-[10px] font-black shadow-md transition-transform active:scale-95 cursor-pointer flex items-center gap-1"
                                        >
                                            <Crown size={11} />
                                            <span>Go VIP</span>
                                        </button>
                                    )}
                                </>
                            ) : (
                                <>
                                    <div className="absolute inset-0 bg-gradient-to-tr from-indigo-900/40 via-purple-900/30 to-pink-900/40" />
                                    <div className="relative z-10 flex flex-col items-center space-y-2 p-4">
                                        <Sparkles className="w-8 h-8 text-amber-400 animate-spin" style={{ animationDuration: '6s' }} />
                                        <h4 className="font-extrabold text-sm text-white">Sponsor Spotlight: LifePartner AI</h4>
                                        <p className="text-[11px] text-slate-300 max-w-xs leading-relaxed">
                                            Connecting hearts worldwide through verified profiles, Kundli matching &amp; safe live dates.
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Progress Bar & Countdown */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-slate-300 px-1">
                                <span>
                                    {rewardType === 'coins'
                                        ? 'Crediting +15 Coins...'
                                        : rewardType === 'direct_message'
                                            ? `Unlocking DM for ${partnerName}...`
                                            : `Unlocking full video for ${partnerName}...`}
                                </span>
                                <span className="text-amber-400 font-mono text-sm">{secondsLeft}s</span>
                            </div>
                            <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-gradient-to-r from-pink-500 via-purple-500 to-indigo-500 transition-all duration-1000 ease-linear rounded-full"
                                    style={{ width: `${((12 - secondsLeft) / 12) * 100}%` }}
                                />
                            </div>
                        </div>

                        {/* Web AdSense Display Banner (never rendered inside native Android WebView) */}
                        {!isNativeApp && (
                            <div className="rounded-xl overflow-hidden bg-black/40 border border-white/5 p-1">
                                <GoogleAdBanner slotId="1994444490" format="horizontal" compact />
                            </div>
                        )}

                        <p className="text-[11px] text-emerald-400 font-semibold flex items-center justify-center gap-1.5">
                            <ShieldCheck size={14} />
                            <span>Your reward will activate automatically in {secondsLeft}s</span>
                        </p>
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}
