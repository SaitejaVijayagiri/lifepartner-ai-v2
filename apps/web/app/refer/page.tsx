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
        api.profile.getMe().then(res => { setUser(res); setLoading(false); }).catch(() => { setLoading(false); toast.error("Could not load referral code."); });
    }, []);

    const handleShare = async () => {
        if (!user?.referral_code) { toast.error("Referral link is still loading."); return; }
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

    if (loading) return <div className="p-10 text-center">Loading...</div>;

    return (
        <div className="min-h-screen bg-slate-50 pb-20">
            {/* Header */}
            <div className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-8 pb-16 rounded-b-[40px] shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 opacity-10 pointer-events-none">
                    <Gift size={200} />
                </div>
                <div className="max-w-md mx-auto text-center relative z-10">
                    <div className="flex justify-start mb-4">
                        <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-indigo-100 hover:text-white font-semibold">
                            <ArrowLeft size={16} /> Back to Dashboard
                        </Link>
                    </div>
                    <h1 className="text-3xl font-bold mb-2">Invite Friends</h1>
                    <p className="text-indigo-100 text-lg">Earn Free Coins together!</p>
                </div>
            </div>

            {/* Card */}
            <div className="max-w-md mx-auto -mt-12 px-4">
                <div className="bg-white rounded-3xl shadow-xl p-6 text-center space-y-6">
                    <div className="w-20 h-20 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-2 animate-bounce">
                        <Gift size={40} />
                    </div>

                    <div>
                        <h2 className="text-2xl font-bold text-gray-800">Give 20, Get 50</h2>
                        <p className="text-gray-500 mt-2 text-sm leading-relaxed">
                            Invite trusted friends &amp; women to LifePartner AI.<br />Women unlock Free Queen VIP + Blurred-Photo Privacy,<br />
                            They get <span className="font-bold text-indigo-600">20 Coins</span> once they finish onboarding &amp; add a photo.<br />
                            You earn <span className="font-bold text-green-600">50 Coins</span> for every verified onboarding.
                        </p>
                    </div>

                    <div className="bg-gray-50 border border-dashed border-gray-300 rounded-xl p-4">
                        <p className="text-xs text-gray-400 uppercase tracking-widest font-bold mb-1">Your Referral Code</p>
                        <div className="flex items-center justify-center gap-2">
                            <span className="text-3xl font-black text-gray-800 tracking-wider font-mono">{user?.referral_code || "LOADING"}</span>
                            <button
                                onClick={() => { if (!user?.referral_code) { toast.error("Code still loading..."); return; } const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.lifepartnerai.in'; navigator.clipboard.writeText(`${origin}/register?ref=${user.referral_code}&utm_source=referral&utm_medium=social&utm_campaign=invite_friend`); toast.success("Invite link & code copied!"); }}
                                className="p-2 hover:bg-gray-200 rounded-full transition-colors"
                            >
                                <Copy size={16} className="text-gray-500" />
                            </button>
                        </div>
                    </div>

                    <Button
                        onClick={handleShare}
                        className="w-full h-14 bg-indigo-600 hover:bg-indigo-700 text-lg font-bold rounded-2xl shadow-lg shadow-indigo-200"
                    >
                        <Share2 className="mr-2" size={20} />
                        Invite Friends
                    </Button>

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
