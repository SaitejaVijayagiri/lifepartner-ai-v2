'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { hasUserUploadedPhoto, isPlaceholderPhoto, isProfilePhotoBlurred } from '@/lib/utils';

const PublicMatchCard = dynamic(() => import('@/components/PublicMatchCard'), { ssr: false });

/**
 * Displays verified, multi-photo member cards on the homepage after initial paint
 * so mobile LCP and initial HTML payload remain unaffected while restoring live social proof.
 */
export default function VerifiedCommunityMarquee() {
    const [topRow, setTopRow] = useState<any[]>([]);
    const [bottomRow, setBottomRow] = useState<any[]>([]);
    const [hiddenIds, setHiddenIds] = useState<Record<string, true>>({});

    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(() => {
            api.profile.getPublicFeatured()
                .then((res) => {
                    if (cancelled || !res?.success) return;
                    if (Array.isArray(res.topRow)) setTopRow(res.topRow);
                    if (Array.isArray(res.bottomRow)) setBottomRow(res.bottomRow);
                })
                .catch(() => {});
        }, 450);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, []);

    const isEligible = (p: any) => {
        if (!p || (p.id && hiddenIds[String(p.id)])) return false;
        const lowerName = String(p.name || '').trim().toLowerCase();
        if (/\b(shree|swetha|anitha|sofia)\b/i.test(lowerName)) return false;
        const cleanAlpha = String(p.name || '').replace(/[^a-zA-Z]/g, '').toLowerCase();
        if (!cleanAlpha || cleanAlpha === 'xr' || cleanAlpha === 'sb' || cleanAlpha.length < 3) return false;
        const ageNum = Number(p.age);
        if (!Number.isFinite(ageNum) || ageNum < 18 || ageNum >= 35) return false;
        if (isProfilePhotoBlurred(p) || !hasUserUploadedPhoto(p)) return false;
        const candidates = Array.isArray(p.photos) && p.photos.length > 0 ? p.photos : [p.photoUrl || p.avatar_url];
        return candidates.some((u: any) => typeof u === 'string' && !isPlaceholderPhoto(u) && !u.toLowerCase().includes('googleusercontent.com'));
    };

    const buildLoop = (items: any[]) => {
        if (items.length === 0) return [];
        const base = items.length >= 6 ? items : Array.from({ length: Math.ceil(6 / items.length) }, () => items).flat();
        return [...base, ...base];
    };

    const visibleTop = topRow.filter(isEligible);
    const visibleBottom = bottomRow.filter(isEligible);
    if (visibleTop.length === 0 && visibleBottom.length === 0) return null;

    const handleUnavailable = (id: string) => {
        if (!id) return;
        setHiddenIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    };

    return (
        <section className="py-16 sm:py-20 bg-slate-950 text-white border-y border-slate-800/80 overflow-hidden relative">
            <div className="max-w-7xl mx-auto px-6 mb-9 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs font-semibold tracking-wide text-slate-200">
                        <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
                        <span>Verified Community</span>
                        <span className="text-slate-500">•</span>
                        <span className="text-indigo-300">Updated Daily</span>
                    </div>
                    <h2 className="text-2xl sm:text-4xl font-heading font-bold tracking-tight text-white">
                        Genuine Matches, Verified Every Day
                    </h2>
                    <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
                        Meet real professionals and families seeking serious marriage and intentional relationships. Women control blurred-photo privacy from day one.
                    </p>
                </div>
                <Link
                    href="/matrimony"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-white transition-colors shrink-0"
                >
                    <span>Explore by City &amp; Community</span>
                    <ArrowRight size={13} />
                </Link>
            </div>

            <div className="space-y-6 marquee-fade-mask overflow-hidden">
                {visibleTop.length > 0 && (
                    <div
                        className="marquee-scroll-left gap-6 pr-6"
                        style={{ animationDuration: `${Math.max(38, visibleTop.length * 4)}s` }}
                    >
                        {buildLoop(visibleTop).map((profile, idx) => (
                            <PublicMatchCard
                                key={`top-${profile.id || 'm'}-${idx}`}
                                match={profile}
                                hideIfNoPhoto={true}
                                hideIfBlurred={true}
                                onImageUnavailable={handleUnavailable}
                            />
                        ))}
                    </div>
                )}
                {visibleBottom.length > 0 && (
                    <div
                        className="marquee-scroll-right gap-6 pr-6"
                        style={{ animationDuration: `${Math.max(42, visibleBottom.length * 4.2)}s` }}
                    >
                        {buildLoop(visibleBottom).map((profile, idx) => (
                            <PublicMatchCard
                                key={`bottom-${profile.id || 'm'}-${idx}`}
                                match={profile}
                                hideIfNoPhoto={true}
                                hideIfBlurred={true}
                                onImageUnavailable={handleUnavailable}
                            />
                        ))}
                    </div>
                )}
            </div>

            <div className="max-w-7xl mx-auto px-6 mt-7 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
                    <Lock size={13} className="text-pink-400 shrink-0" />
                    Only public profiles appear here — women can keep their photos blurred until accepting a request.
                </span>
                <Link href="/for-women" className="font-semibold text-emerald-300 hover:text-emerald-200 transition-colors">
                    Join Free as Woman with Photo Privacy Shield →
                </Link>
            </div>
        </section>
    );
}
