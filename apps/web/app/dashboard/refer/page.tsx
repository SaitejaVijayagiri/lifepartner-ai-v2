'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { Gift, Copy, Share2, Award, Users, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/components/ui/Toast';

export default function ReferralPage() {
    const toast = useToast();
    const [referralData, setReferralData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);

    const fetchReferrals = async () => {
        setLoading(true);
        setLoadError(false);
        try {
            const data = await api.get('/profile/referrals');
            setReferralData(data);
        } catch (error) {
            console.error("Failed to load referrals", error);
            setLoadError(true);
            toast.error("Could not load referral details. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchReferrals();
    }, []);

    const getInviteUrl = (code: string) => {
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.lifepartnerai.in';
        return `${origin}/register?ref=${encodeURIComponent(code)}&utm_source=referral&utm_medium=social&utm_campaign=invite_friend`;
    };

    const handleCopy = () => {
        if (!referralData?.referralCode) {
            toast.error("Your referral code is still loading. Please try again.");
            return;
        }
        navigator.clipboard.writeText(getInviteUrl(referralData.referralCode));
        toast.success("Referral link copied!");
    };

    const handleCopyCode = () => {
        if (!referralData?.referralCode) {
            toast.error("Your referral code is still loading. Please try again.");
            return;
        }
        navigator.clipboard.writeText(referralData.referralCode);
        toast.success(`Code ${referralData.referralCode} copied!`);
    };

    const handleShare = async () => {
        if (!referralData?.referralCode) {
            toast.error("Your referral code is still loading. Please try again.");
            return;
        }
        const link = getInviteUrl(referralData.referralCode);
        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'Join LifePartner AI — Safe Matchmaking for Women & Families',
                    text: `Join me on LifePartner AI! Complete your profile & photo using code ${referralData.referralCode} to get 20 bonus coins (Women get Free Lifetime Queen VIP & Blurred-Photo Privacy):`,
                    url: link,
                });
            } catch (err: any) {
                if (err?.name !== 'AbortError') {
                    handleCopy();
                }
            }
        } else {
            handleCopy();
        }
    };

    if (loading) {
        return (
            <div className="flex h-[100dvh] items-center justify-center bg-slate-50 dark:bg-gray-900">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-gray-900 p-6">
            <div className="max-w-3xl mx-auto">
                <Link href="/dashboard" className="flex items-center gap-2 text-gray-500 hover:text-indigo-600 mb-8 transition-colors">
                    <ArrowLeft size={18} /> Back to Dashboard
                </Link>

                {loadError && (
                    <div className="mb-6 p-4 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300">
                        <span>Could not load your latest referral data.</span>
                        <button
                            type="button"
                            onClick={fetchReferrals}
                            className="px-4 py-1.5 rounded-lg bg-red-600 text-white font-bold text-xs hover:bg-red-700 transition-colors"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {/* Hero Banner */}
                <div className="bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 rounded-3xl p-8 sm:p-12 text-white shadow-xl relative overflow-hidden mb-8">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl transform translate-x-1/2 -translate-y-1/2"></div>
                    <Gift size={48} className="mb-6 opacity-90" />
                    <h1 className="text-3xl sm:text-5xl font-black mb-4">Invite Trusted Friends. Grow Safely.</h1>
                    <p className="text-indigo-100 text-lg mb-6 max-w-lg">
                        Invite singles and families to LifePartner AI. When they sign up with your link or code and complete onboarding with a photo, they receive <span className="font-bold text-white">20 Coins</span> and you earn <span className="font-bold text-white">50 Coins</span> (up to {referralData?.dailyLimit || 10} rewards/day). Women also receive <span className="font-bold text-white">Free Lifetime Queen VIP</span> &amp; Blurred-Photo Privacy!
                    </p>
                    
                    <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 border border-white/20">
                        <div className="flex-1 text-center sm:text-left break-all">
                            <div className="font-mono text-sm sm:text-base font-bold tracking-wider">
                                www.lifepartnerai.in/register?ref={referralData?.referralCode || '...'}
                            </div>
                            {referralData?.referralCode && (
                                <button
                                    type="button"
                                    onClick={handleCopyCode}
                                    className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-bold text-indigo-100 hover:text-white underline underline-offset-2"
                                >
                                    Code: <span className="font-mono tracking-widest">{referralData.referralCode}</span> (Copy code)
                                </button>
                            )}
                        </div>
                        <div className="flex gap-2 w-full sm:w-auto">
                            <button onClick={handleCopy} className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-white/20 hover:bg-white/30 rounded-xl transition-all font-bold">
                                <Copy size={18} /> Copy
                            </button>
                            <button onClick={handleShare} className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-white text-indigo-600 rounded-xl transition-all font-bold shadow-lg hover:scale-105 active:scale-95">
                                <Share2 size={18} /> Share
                            </button>
                        </div>
                    </div>
                </div>

                {/* Stats Grid */}
                <div className="grid sm:grid-cols-2 gap-6 mb-8">
                    <div className="bg-white dark:bg-gray-800 rounded-3xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm flex items-center gap-6">
                        <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-gray-700 text-indigo-500 flex items-center justify-center">
                            <Users size={28} />
                        </div>
                        <div>
                            <p className="text-sm text-gray-500 font-bold uppercase tracking-widest">Friends Joined</p>
                            <h3 className="text-4xl font-black text-gray-900 dark:text-gray-100">{referralData?.totalReferrals || 0}</h3>
                            {(referralData?.totalReferrals || 0) > 0 && (
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                    {referralData?.creditedReferrals ?? 0} rewarded · {referralData?.pendingReferrals ?? 0} pending onboarding &amp; photo
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-3xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm flex items-center gap-6">
                        <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-gray-700 text-amber-500 flex items-center justify-center">
                            <Award size={28} />
                        </div>
                        <div>
                            <p className="text-sm text-gray-500 font-bold uppercase tracking-widest">Bonus Coins Earned</p>
                            <h3 className="text-4xl font-black text-gray-900 dark:text-gray-100">
                                {typeof referralData?.totalCoinsEarned === 'number'
                                    ? referralData.totalCoinsEarned
                                    : (referralData?.creditedReferrals ?? 0) * 50}
                            </h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Credited upon profile + photo completion</p>
                        </div>
                    </div>
                </div>

                {/* Recent Referrals List */}
                <div className="bg-white dark:bg-gray-800 rounded-3xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-6">Your Network</h3>
                    
                    {Array.isArray(referralData?.referrals) && referralData.referrals.length > 0 ? (
                        <div className="space-y-4">
                            {(Array.isArray(referralData?.referrals) ? referralData.referrals : []).map((ref: any, idx: number) => (
                                <div key={ref.id || idx} className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800">
                                    <div className="flex items-center gap-4">
                                        <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900 flex items-center justify-center text-indigo-600 font-bold">
                                            {(ref.full_name || 'U').charAt(0)}
                                        </div>
                                        <div>
                                            <p className="font-bold text-gray-900 dark:text-gray-100">{ref.full_name || 'Anonymous User'}</p>
                                            <p className="text-xs text-gray-500">{new Date(ref.created_at).toLocaleDateString()}</p>
                                        </div>
                                    </div>
                                    <div>
                                        {ref.rewarded ? (
                                            <span className="px-3 py-1 rounded-full bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 text-xs font-bold uppercase tracking-wide">
                                                +{ref.coinsEarned || 50} Coins Credited
                                            </span>
                                        ) : ref.onboardingCompleted ? (
                                            <span className="px-3 py-1 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 text-xs font-bold uppercase tracking-wide">
                                                Daily Limit Reached
                                            </span>
                                        ) : (
                                            <span className="px-3 py-1 rounded-full bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300 text-xs font-bold uppercase tracking-wide">
                                                Pending Onboarding &amp; Photo
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-12">
                            <Users size={48} className="mx-auto text-gray-300 dark:text-gray-600 mb-4" />
                            <p className="text-gray-500 font-medium">You haven't invited anyone yet.</p>
                            <p className="text-sm text-gray-400 mt-2">Share your link to unlock premium rewards!</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
