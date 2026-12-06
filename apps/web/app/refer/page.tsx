'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Share2, Copy, Gift, ArrowLeft, Users } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';

export default function ReferPage() {
    const [user, setUser] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const toast = useToast();

    useEffect(() => {
        if (typeof window !== 'undefined' && !localStorage.getItem('token')) {
            setLoading(false);
            return;
        }
        api.profile.getMe().then(res => { setUser(res); setLoading(false); }).catch(() => { setLoading(false); });
    }, []);

    const handleShare = async () => {
        if (!user?.referral_code) { toast.info("Sign in first to share your personal referral code."); return; }
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.lifepartnerai.in';
        const link = `${origin}/register?ref=${user.referral_code}&utm_source=referral&utm_medium=social&utm_campaign=invite_friend`;
        const inviteText = `Join me on LifePartner AI — women get Free Lifetime Queen VIP, Blurred-Photo Privacy, and verified matches! Use my invite code ${user.referral_code}:`;

        // Mobile Share API handles URL separate from Text
        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'Join LifePartner AI — Safe Women-First Matchmaking',
                    text: inviteText,
                    url: link
                });
            } catch (err: any) {
                if (err?.name !== 'AbortError') {
                    const text = `${inviteText} ${link}`;
                    navigator.clipboard.writeText(text);
                    toast.success("Invite link copied to clipboard!");
                }
            }
        } else {
            // Fallback for desktop copy
            const text = `${inviteText} ${link}`;
            navigator.clipboard.writeText(text);
            toast.success("Invite link copied to clipboard!");
        }

    };

    if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-900 text-gray-600 dark:text-gray-300 p-10">Loading...</div>;

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-gray-900 pb-20">
            {/* Header */}
            <div className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-8 pb-16 rounded-b-[40px] shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 opacity-10 pointer-events-none">
                    <Gift size={200} />
                </div>
                <div className="max-w-md mx-auto text-center relative z-10">
                    <div className="flex justify-start mb-4">
                        <Link href={user ? "/dashboard" : "/"} className="inline-flex items-center gap-1.5 text-sm text-indigo-100 hover:text-white font-semibold">
                            <ArrowLeft size={16} /> {user ? "Back to Dashboard" : "Back to Home"}
                        </Link>
                    </div>
                    <h1 className="text-3xl font-bold mb-2">Invite Friends</h1>
                    <p className="text-indigo-100 text-lg">Earn Free Coins together!</p>
                </div>
            </div>

            {/* Card */}
            <div className="max-w-md mx-auto -mt-12 px-4">
                <div className="bg-white dark:bg-gray-950 border border-gray-100 dark:border-gray-800 rounded-3xl shadow-xl p-6 text-center space-y-6">
                    <div className="w-20 h-20 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-full flex items-center justify-center mx-auto mb-2 animate-bounce">
                        <Gift size={40} />
                    </div>

                    <div>
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">Give 20, Get 50</h2>
                        <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm leading-relaxed">
                            Invite trusted friends &amp; women to LifePartner AI.<br />Women unlock Free Queen VIP + Blurred-Photo Privacy,<br />
                            They get <span className="font-bold text-indigo-600 dark:text-indigo-400">20 Coins</span> once they finish onboarding &amp; add a photo.<br />
                            You earn <span className="font-bold text-green-600 dark:text-green-400">50 Coins</span> for every verified onboarding.
                        </p>
                    </div>

                    {user?.referral_code ? (
                        <>
                            <div className="bg-gray-50 dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-xl p-4">
                                <p className="text-xs text-gray-400 dark:text-gray-500 uppercase tracking-widest font-bold mb-1">Your Referral Code</p>
                                <div className="flex items-center justify-center gap-2">
                                    <span className="text-2xl sm:text-3xl font-black text-gray-800 dark:text-gray-100 tracking-wider font-mono">{user.referral_code}</span>
                                    <button
                                        onClick={() => { const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.lifepartnerai.in'; navigator.clipboard.writeText(`${origin}/register?ref=${user.referral_code}&utm_source=referral&utm_medium=social&utm_campaign=invite_friend`); toast.success("Invite link & code copied!"); }}
                                        aria-label="Copy referral link"
                                        className="p-2.5 min-w-[36px] min-h-[36px] flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-800 rounded-full transition-colors"
                                    >
                                        <Copy size={16} className="text-gray-500 dark:text-gray-400" />
                                    </button>
                                </div>
                            </div>

                            <Button
                                onClick={handleShare}
                                className="w-full h-14 bg-indigo-600 hover:bg-indigo-700 text-lg font-bold rounded-2xl shadow-lg shadow-indigo-200 dark:shadow-indigo-950"
                            >
                                <Share2 className="mr-2" size={20} />
                                Invite Friends
                            </Button>
                        </>
                    ) : (
                        <div className="space-y-3">
                            <p className="text-sm text-gray-600 dark:text-gray-300">
                                Sign in or register for free to get your personal invite code.
                            </p>
                            <div className="flex gap-3">
                                <Link href="/login" className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm text-center transition-colors">
                                    Sign In
                                </Link>
                                <Link href="/register" className="flex-1 py-3 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 font-bold text-sm text-center transition-colors">
                                    Create Account
                                </Link>
                            </div>
                        </div>
                    )}

                    <Link
                        href="/dashboard/refer"
                        className="inline-flex items-center justify-center gap-2 text-sm font-bold text-indigo-600 hover:text-indigo-700"
                    >
                        <Users size={16} /> View Referral Stats &amp; Invited Friends
                    </Link>

                    <p className="text-xs text-gray-400">
                        * Referral coins are credited after your friend completes onboarding &amp; uploads a photo. Max 10 paid invites/day.
                    </p>
                </div>
            </div>
        </div>
    );
}
