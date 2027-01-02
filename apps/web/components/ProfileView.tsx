'use client';
import { getZodiacSymbol, getReligionSymbol } from '@/lib/religionUtils';
import { formatLocationString, getProfilePhotoUrl, isPlaceholderPhoto, hasUserUploadedPhoto, isProfileVerified } from '@/lib/utils';
import VerificationBadge from './VerificationBadge';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Play, Edit, Shield, X, Coins, Star, Trash2, Share2, Copy, Check, Archive, Clock } from 'lucide-react';
import RequestVerificationButton from '@/components/RequestVerificationButton';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';
import { confirmAction, promptAction } from '@/components/ui/ConfirmDialog';

const StoryModal = dynamic(() => import('./StoryModal'), { ssr: false });

interface ProfileViewProps {
    profile: any;
    onEdit: () => void;
}

export default function ProfileView({ profile, onEdit }: ProfileViewProps) {
    const toast = useToast();
    const [activeTab, setActiveTab] = useState('highlights');
    const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [localStories, setLocalStories] = useState<any[]>(profile.stories || []);
    const [activeHighlightSet, setActiveHighlightSet] = useState<any>(null);
    const [copiedId, setCopiedId] = useState(false);
    const [showStoryArchive, setShowStoryArchive] = useState(false);
    const [archiveStories, setArchiveStories] = useState<any[]>([]);
    const [loadingArchive, setLoadingArchive] = useState(false);
    const [archivingId, setArchivingId] = useState<string | null>(null);

    const handleToggleStoryArchive = async () => {
        if (showStoryArchive) {
            setShowStoryArchive(false);
            return;
        }
        setShowStoryArchive(true);
        setLoadingArchive(true);
        try {
            const res = await api.profile.getStoryArchive();
            setArchiveStories(Array.isArray(res?.archive) ? res.archive : []);
        } catch {
            toast.error('Failed to load story archive');
        } finally {
            setLoadingArchive(false);
        }
    };

    const handlePinArchiveStory = async (st: any) => {
        if (!st?.id || archivingId) return;
        const alreadyPinned = localStories.some((s: any) => String(s.id) === String(st.id) && (s.isHighlight || s.is_highlight));
        let title: string | undefined;
        if (!alreadyPinned && typeof window !== 'undefined') {
            const input = await promptAction({
                title: 'Pin to Highlights',
                message: 'Name this highlight (optional):',
                defaultValue: st.highlightTitle || '',
                placeholder: 'e.g. Travel, Family, Vibes',
                confirmLabel: 'Pin Highlight',
                variant: 'primary'
            });
            if (input === null) return;
            title = input.trim() || undefined;
        }
        setArchivingId(String(st.id));
        try {
            const res = await api.profile.toggleStoryHighlight(st.id, title);
            if (res?.success) {
                const pinned = Boolean(res.isHighlight);
                const resolvedTitle = res.highlightTitle ?? title ?? st.highlightTitle;
                setArchiveStories(prev => prev.map(item =>
                    String(item.id) === String(st.id)
                        ? { ...item, isHighlight: pinned, is_highlight: pinned, highlightTitle: resolvedTitle }
                        : item
                ));
                setLocalStories(prev => {
                    const exists = prev.some((s: any) => String(s.id) === String(st.id));
                    if (exists) {
                        return prev.map((s: any) => String(s.id) === String(st.id)
                            ? { ...s, isHighlight: pinned, is_highlight: pinned, ...(resolvedTitle !== undefined ? { highlightTitle: resolvedTitle } : {}) }
                            : s
                        );
                    }
                    return pinned ? [{ ...st, isHighlight: true, is_highlight: true, highlightTitle: resolvedTitle }, ...prev] : prev;
                });
                toast.success(pinned ? 'Pinned to Highlights!' : 'Removed from Highlights');
            }
        } catch {
            toast.error('Failed to update highlight');
        } finally {
            setArchivingId(null);
        }
    };

    const displayProfileId = profile.profile_id || profile.profileId || (profile.referral_code ? `LP-${String(profile.referral_code).toUpperCase()}` : (profile.id ? `LP-${String(profile.id).slice(0, 8).toUpperCase()}` : ''));
    const displayHandle = profile.handle || (profile.name ? `@${String(profile.name).toLowerCase().replace(/[^a-z0-9]/g, '')}` : '');

    const handleCopyId = (e?: React.MouseEvent) => {
        if (e) {
            e.stopPropagation();
            e.preventDefault();
        }
        if (!displayProfileId) return;
        navigator.clipboard.writeText(displayProfileId);
        setCopiedId(true);
        toast.success(`Copied Profile ID: ${displayProfileId}`);
        setTimeout(() => setCopiedId(false), 2000);
    };

    useEffect(() => {
        setLocalStories(profile.stories || []);
    }, [profile.stories]);

    // Ensure we have an array
    const photos: string[] = profile.photos?.length > 0
        ? profile.photos
        : [profile.photoUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile.id}`];

    const hasUploadedPhoto = hasUserUploadedPhoto(profile) && photos.some(p => !isPlaceholderPhoto(p));

    return (
        <div className="bg-white dark:bg-gray-900 w-full rounded-2xl overflow-hidden flex flex-col md:flex-row shadow-sm border border-gray-100 dark:border-gray-800 min-h-[600px]">

            {/* LEFT: Image Section */}
            <div className="w-full md:w-[40%] bg-gray-950 relative group shrink-0 h-[450px] md:h-auto overflow-hidden">
                {!hasUploadedPhoto ? (
                    <div className="w-full h-full min-h-[420px] bg-gradient-to-br from-[#12162a] via-[#0d1020] to-[#1c122c] relative flex flex-col items-center justify-center p-6 text-center select-none overflow-hidden">
                        {/* Ambient Glows */}
                        <div className="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-gradient-to-br from-purple-600/25 to-pink-600/15 blur-3xl pointer-events-none" />
                        <div className="absolute -bottom-20 -left-20 w-56 h-56 rounded-full bg-gradient-to-tr from-indigo-600/25 to-teal-600/15 blur-3xl pointer-events-none" />

                        {/* Mandala Watermark */}
                        <svg className="absolute -right-12 -top-12 w-64 h-64 text-white/[0.035] pointer-events-none" viewBox="0 0 100 100" fill="currentColor">
                            <circle cx="50" cy="50" r="45" stroke="currentColor" strokeWidth="0.5" fill="none" />
                            <circle cx="50" cy="50" r="35" stroke="currentColor" strokeWidth="0.5" fill="none" />
                            <circle cx="50" cy="50" r="25" stroke="currentColor" strokeWidth="0.5" fill="none" />
                            <path d="M50 5 L50 95 M5 50 L95 50 M18 18 L82 82 M18 82 L82 18" stroke="currentColor" strokeWidth="0.5" />
                        </svg>

                        {/* Monogram Crest */}
                        <div className="relative mb-3.5 z-10">
                            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full p-[3px] bg-gradient-to-tr from-amber-400 via-rose-500 to-purple-600 shadow-2xl shadow-purple-950/60">
                                <div className="w-full h-full rounded-full bg-[#121626] flex items-center justify-center">
                                    <span className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-br from-amber-200 via-rose-200 to-purple-200">
                                        {(() => {
                                            const clean = (profile.name || '').replace(/[^a-zA-Z\s]/g, '').trim();
                                            if (!clean) return 'LP';
                                            const parts = clean.split(/\s+/).filter(Boolean);
                                            return parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : clean.slice(0, 2).toUpperCase();
                                        })()}
                                    </span>
                                </div>
                            </div>
                            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-pink-600 border-2 border-white/40 flex items-center justify-center text-xs shadow-md">
                                📷
                            </div>
                        </div>

                        <div className="relative z-20 max-w-xs">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 text-xs font-bold mb-2">
                                📷 Photo Not Uploaded
                            </span>
                            <h3 className="text-xl font-black text-white tracking-tight">
                                {profile.name || 'Member'}{profile.age ? `, ${profile.age}` : ''}
                            </h3>
                            <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                                Upload a real photo to receive up to 4x more interests and partner matches!
                            </p>

                            <div className="mt-4 flex items-center justify-center gap-2">
                                <Button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onEdit();
                                    }}
                                    className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold text-xs h-10 px-5 rounded-xl shadow-lg"
                                >
                                    📷 Upload Photo Now ➔
                                </Button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        <img
                            src={photos[currentPhotoIndex]}
                            alt={profile.name}
                            onClick={() => setIsFullscreen(true)}
                            className="w-full h-full object-contain md:object-cover opacity-90 transition-opacity duration-500 cursor-zoom-in"
                            onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.onerror = () => { target.onerror = null; target.src = '/avatar-fallback.svg'; };
                                target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(profile.name || 'User')}`;
                            }}
                        />

                        {/* Photo Index Badge & Highlights Badge */}
                        <div className="absolute top-4 left-4 flex items-center gap-2 z-20">
                            {photos.length > 1 && (
                                <div className="bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-white text-[10px] font-bold uppercase tracking-wider border border-white/10">
                                    📸 {currentPhotoIndex + 1} / {photos.length}
                                </div>
                            )}
                            {localStories.length > 0 && (
                                <span className="bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow-lg border border-white/20 flex items-center gap-1">
                                    ⭐ Highlights
                                </span>
                            )}
                        </div>
                    </>
                )}

                {/* Overlay Text */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent p-6 z-20 pointer-events-none">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5 pointer-events-auto">
                        {displayProfileId && (
                            <button
                                type="button"
                                onClick={handleCopyId}
                                className="inline-flex items-center gap-1.5 text-purple-200 hover:text-white text-[11px] font-mono font-bold bg-purple-950/80 hover:bg-purple-900 border border-purple-400/40 px-2.5 py-0.5 rounded-full backdrop-blur-md transition-all active:scale-95 cursor-pointer shadow-md"
                                title="Click to copy your Profile ID"
                            >
                                <span>🆔 {displayProfileId}</span>
                                {copiedId ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} className="text-purple-300" />}
                            </button>
                        )}
                        {displayHandle && (
                            <span className="inline-flex items-center text-indigo-200 text-[11px] font-semibold bg-indigo-950/70 border border-indigo-400/30 px-2.5 py-0.5 rounded-full backdrop-blur-md">
                                {displayHandle}
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        <h2 className="text-2xl font-extrabold text-white tracking-tight drop-shadow-md">{profile.name}, {profile.age}</h2>
                        {isProfileVerified(profile) && (
                            <VerificationBadge size={18} className="drop-shadow-md" showTooltip />
                        )}
                    </div>
                    <p className="text-gray-300 text-xs sm:text-sm font-medium mt-1 drop-shadow-sm flex items-center gap-1.5">
                        <span className="bg-white/15 px-2.5 py-0.5 rounded text-[10px] uppercase font-bold text-white tracking-wider backdrop-blur-sm border border-white/10">
                            {profile.career?.profession || "Member"}
                        </span>
                        <span className="text-white/40">•</span>
                        <span className="text-gray-300">{formatLocationString(profile.location)}</span>
                    </p>
                </div>

                {/* Navigation Dots */}
                {photos.length > 1 && (
                    <div className="absolute bottom-20 left-0 right-0 flex justify-center gap-2 z-30">
                        {photos.map((_, idx) => (
                            <button
                                key={idx}
                                onClick={() => setCurrentPhotoIndex(idx)}
                                className={`w-2 h-2 rounded-full transition-all ${idx === currentPhotoIndex ? 'bg-white w-4' : 'bg-white/40'}`}
                            />
                        ))}
                    </div>
                )}

                {/* Prev/Next Touch Areas (only when real photos exist) */}
                {hasUploadedPhoto && (
                    <div className="absolute inset-0 flex z-10">
                        <div className="w-[30%] h-full cursor-pointer" onClick={() => setCurrentPhotoIndex(prev => prev === 0 ? photos.length - 1 : prev - 1)} />
                        <div className="w-[40%] h-full cursor-zoom-in" onClick={() => setIsFullscreen(true)} />
                        <div className="w-[30%] h-full cursor-pointer" onClick={() => setCurrentPhotoIndex(prev => prev === photos.length - 1 ? 0 : prev + 1)} />
                    </div>
                )}
            </div>

            {/* RIGHT: Content & Details */}
            <div className="w-full md:w-[60%] flex flex-col bg-white dark:bg-gray-900">

                {/* Header with Edit Button */}
                <div className="p-3.5 sm:p-4 border-b border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:flex-wrap sm:justify-between sm:items-center gap-3 sm:sticky sm:top-20 bg-white/95 dark:bg-gray-900/95 backdrop-blur z-20">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <h3 className="font-bold text-gray-800 dark:text-gray-100">My Profile</h3>
                        {displayProfileId && (
                            <button
                                type="button"
                                onClick={handleCopyId}
                                className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 dark:hover:bg-purple-900/60 border border-purple-200 dark:border-purple-800 px-2.5 py-1 rounded-full transition-all active:scale-95 cursor-pointer"
                                title="Click to copy your Profile ID"
                            >
                                <span>🆔 {displayProfileId}</span>
                                {copiedId ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} className="text-purple-500" />}
                            </button>
                        )}
                        {displayHandle && (
                            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2.5 py-1 rounded-full border border-gray-200 dark:border-gray-700 truncate max-w-[160px]">
                                {displayHandle}
                            </span>
                        )}
                        {isProfileVerified(profile) && (
                            <span className="bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 border border-blue-200 dark:border-blue-800/60">
                                <VerificationBadge size={13} interactive /> Selfie Verified
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        {!isProfileVerified(profile) && (
                            <RequestVerificationButton className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 justify-center whitespace-nowrap text-xs" />
                        )}

                        <Button
                            variant="outline"
                            onClick={async () => {
                                const refSuffix = profile.referral_code ? `&ref=${encodeURIComponent(profile.referral_code)}` : '';
                                const familyUrl = `${window.location.origin}/profile/${displayProfileId || profile.id || profile.user_id}?family=1${refSuffix}`;
                                const summaryText = `📋 Family Biodata Summary for ${profile.name} (${profile.age ? `${profile.age} yrs` : ''}${profile.career?.profession ? ` • ${profile.career.profession}` : ''}) on LifePartner AI:`;
                                if (navigator.share) {
                                    try {
                                        await navigator.share({
                                            title: `${profile.name} • Family Biodata`,
                                            text: summaryText,
                                            url: familyUrl
                                        });
                                        return;
                                    } catch (e) {}
                                }
                                try {
                                    await navigator.clipboard.writeText(`${summaryText}\n${familyUrl}`);
                                    toast.success("Family-safe biodata link copied!");
                                } catch (e) {
                                    toast.error("Failed to copy family link");
                                }
                            }}
                            size="sm"
                            className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 justify-center whitespace-nowrap text-xs border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                            title="Share read-only biodata with parents or family"
                        >
                            👨‍👩‍👧 Family Link
                        </Button>

                        <Button
                            onClick={async () => {
                                const ageStr = profile.age ? `${profile.age} yrs` : '';
                                const profStr = profile.career?.profession || profile.profession || '';
                                const locStr = formatLocationString(profile.location) || '';
                                const relStr = profile.religion?.religion || profile.religion?.faith || '';
                                const detailChips = [ageStr, profStr, locStr, relStr].filter(Boolean).join(' • ');
                                const shareText = `✨ Check out ${profile.name}${detailChips ? ` (${detailChips})` : ''} on LifePartner AI! (ID: ${displayProfileId})`.trim();
                                const shareRef = profile.referral_code ? `&ref=${encodeURIComponent(profile.referral_code)}` : '';
                                const shareUrl = `${window.location.origin}/profile/${displayProfileId || profile.id || profile.user_id}?utm_source=share&utm_medium=social&utm_campaign=profile_view_share${shareRef}`;

                                if (navigator.share) {
                                    try {
                                        await navigator.share({
                                            title: `${profile.name} • LifePartner AI Profile`,
                                            text: shareText,
                                            url: shareUrl
                                        });
                                        return;
                                    } catch (e) {}
                                }
                                try {
                                    await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
                                    toast.success("Profile details & link copied!");
                                } catch (e) {
                                    toast.error("Failed to copy link");
                                }
                            }}
                            variant="outline"
                            size="sm"
                            className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 justify-center whitespace-nowrap text-xs gap-1.5 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                            title="Share Profile Link"
                        >
                            <Share2 size={14} />
                            <span>Share</span>
                        </Button>

                        <Button onClick={onEdit} variant="outline" size="sm" className="flex-1 min-w-[140px] sm:flex-initial sm:min-w-0 justify-center whitespace-nowrap text-xs gap-1.5 border-indigo-100 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30">
                            <Edit size={14} /> Edit Profile
                        </Button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="border-b border-gray-100 dark:border-gray-800 px-6">
                    <div className="flex space-x-6 overflow-x-auto no-scrollbar py-3">
                        {['highlights', 'about', 'personal', 'career', 'preferences', 'family'].map(tab => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={`
                                    pb-2 text-sm font-semibold capitalize whitespace-nowrap transition-all
                                    ${activeTab === tab
                                        ? 'text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600 dark:border-indigo-400 font-bold'
                                        : 'text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 border-transparent'}
                                `}
                            >
                                {tab === 'highlights' ? '⭐ Highlights' : tab}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Scrollable Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-8 h-full md:h-auto">

                    {activeTab === 'highlights' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            {/* Key Highlights Card */}
                            <div className="bg-gradient-to-br from-amber-500/10 via-purple-500/10 to-pink-500/10 p-5 rounded-2xl border border-amber-400/30 shadow-md space-y-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-extrabold text-sm uppercase tracking-wider">
                                        <span className="text-base">⭐</span>
                                        <span>Key Profile Highlights</span>
                                    </div>
                                    <span className="bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-700">
                                        Verified Overview
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-3 pt-1">
                                    <InfoCard label="Profession" value={profile.career?.profession || "Member"} />
                                    <InfoCard label="Education" value={profile.career?.education || profile.career?.degree || "-"} />
                                    <InfoCard label="Faith / Religion" value={profile.religion?.faith || profile.religion?.religion || "-"} />
                                    <InfoCard label="Caste / Gothra" value={profile.religion?.caste || profile.horoscope?.gothra || "-"} />
                                    <InfoCard label="Location" value={formatLocationString(profile.location)} />
                                    <InfoCard label="Marital Status" value={(!profile.maritalStatus || profile.maritalStatus === "Never Married" || profile.maritalStatus === "Single / Never Married") ? "Single" : profile.maritalStatus} />
                                    <InfoCard label="Diet" value={profile.lifestyle?.diet || "-"} />
                                    <InfoCard label="Zodiac & Star" value={profile.horoscope?.zodiacSign ? `${getZodiacSymbol(profile.horoscope.zodiacSign)} ${profile.horoscope.zodiacSign}${profile.horoscope?.nakshatra ? ` • ${profile.horoscope.nakshatra}` : ''}` : (profile.horoscope?.nakshatra || "-")} />
                                </div>
                            </div>

                            {/* Wallet & Coins Balance Card */}
                            <div className="bg-gradient-to-r from-amber-500/10 via-yellow-500/15 to-amber-600/10 p-5 rounded-2xl border border-amber-300/60 dark:border-amber-700/50 flex items-center justify-between gap-4 shadow-sm">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-600 dark:text-amber-300 shrink-0 shadow-inner">
                                        <Coins size={24} className="fill-amber-400 text-amber-600" />
                                    </div>
                                    <div>
                                        <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider">My Coin Balance</div>
                                        <div className="text-2xl font-black text-amber-900 dark:text-amber-100 flex items-center gap-1.5">
                                            <span>{profile.coins || 0}</span>
                                            <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Coins</span>
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => {
                                        if (typeof window !== 'undefined') {
                                            const event = new CustomEvent('open_coin_store');
                                            window.dispatchEvent(event);
                                        }
                                    }}
                                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-500 hover:from-amber-600 hover:to-yellow-600 text-slate-950 font-black text-xs shadow-md active:scale-95 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
                                >
                                    <span>+ Add Coins</span>
                                </button>
                            </div>

                            {/* Story Highlights Reel */}
                            <div className="p-5 rounded-2xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-100 dark:border-purple-900/40 space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                    <h4 className="text-xs font-extrabold text-purple-900 dark:text-purple-200 uppercase tracking-wider flex items-center gap-1.5">
                                        <span>⭐</span> My Profile Highlights Reel
                                    </h4>
                                    <button
                                        type="button"
                                        onClick={handleToggleStoryArchive}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                                            showStoryArchive
                                                ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                                                : 'bg-white/80 dark:bg-gray-800/80 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-700 hover:bg-purple-100'
                                        }`}
                                    >
                                        <Archive size={12} />
                                        <span>
                                            Archive{profile.storyArchiveCount ? ` (${profile.storyArchiveCount})` : archiveStories.length > 0 ? ` (${archiveStories.length})` : ''}
                                        </span>
                                    </button>
                                </div>

                                {(() => {
                                    const highlightedStories = (localStories || []).filter((s: any) => Boolean(s.isHighlight || s.is_highlight));
                                    if (highlightedStories.length === 0) {
                                        return (
                                            <div className="text-center py-7 px-4 bg-white/70 dark:bg-gray-800/70 rounded-2xl border border-dashed border-purple-200 dark:border-purple-800/60 space-y-2.5">
                                                <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-amber-400/20 via-rose-500/20 to-purple-600/20 flex items-center justify-center mx-auto text-2xl shadow-inner">
                                                    ⭐
                                                </div>
                                                <h5 className="font-bold text-sm text-gray-800 dark:text-gray-200">No Highlights Pinned Yet</h5>
                                                <p className="text-xs text-gray-500 dark:text-gray-400 max-w-xs mx-auto leading-relaxed">
                                                    Post a 24-hour story from your feed, open it, and tap the Star (⭐) icon to pin it permanently to your profile highlights reel!
                                                </p>
                                            </div>
                                        );
                                    }

                                    return (
                                        <div className="flex items-center gap-3 sm:gap-4 overflow-x-auto no-scrollbar py-2 px-1 scroll-smooth touch-pan-x overscroll-x-contain">
                                            {highlightedStories.map((hStory: any, idx: number) => (
                                                <div
                                                    key={hStory.id || idx}
                                                    className="relative flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer select-none"
                                                    onClick={() => {
                                                        setActiveHighlightSet({
                                                            stories: highlightedStories,
                                                            initialIndex: idx,
                                                            user: {
                                                                id: profile.id,
                                                                name: profile.name || 'My Profile',
                                                                photoUrl: getProfilePhotoUrl(profile)
                                                            }
                                                        });
                                                    }}
                                                >
                                                    <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full p-[2.5px] bg-gradient-to-tr from-amber-400 via-rose-500 to-purple-600 shadow-md group-hover:scale-105 active:scale-95 transition-all">
                                                        <div className="w-full h-full rounded-full p-[1.5px] bg-white dark:bg-gray-900 overflow-hidden shadow-inner">
                                                            {hStory.type === 'video' ? (
                                                                <video src={hStory.url} className="w-full h-full object-cover" muted playsInline />
                                                            ) : (
                                                                <img src={hStory.url} className="w-full h-full object-cover" alt="Highlight" loading="lazy" />
                                                            )}
                                                        </div>

                                                        {/* Permanent Star Badge */}
                                                        <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-gradient-to-tr from-amber-400 to-amber-600 text-white flex items-center justify-center text-[10px] shadow-md border-2 border-white dark:border-gray-900 pointer-events-none">
                                                            ⭐
                                                        </span>

                                                        {/* Desktop Quick Actions (Hover Only - Never blocks image on mobile) */}
                                                        <div className="hidden sm:group-hover:flex absolute inset-0 rounded-full bg-black/40 backdrop-blur-[1px] items-center justify-center gap-1.5 transition-opacity duration-200">
                                                            <button
                                                                type="button"
                                                                onClick={async (e) => {
                                                                    e.stopPropagation();
                                                                    try {
                                                                        const res = await api.profile.toggleStoryHighlight(hStory.id);
                                                                        if (res?.success) {
                                                                            const updated = localStories.map((s: any) =>
                                                                                String(s.id) === String(hStory.id) ? { ...s, isHighlight: false, is_highlight: false } : s
                                                                            );
                                                                            setLocalStories(updated);
                                                                            profile.stories = updated;
                                                                            toast.success("Removed from highlights");
                                                                        }
                                                                    } catch (err: any) {
                                                                        toast.error("Failed to unhighlight story");
                                                                    }
                                                                }}
                                                                className="p-1.5 rounded-full bg-amber-500/90 text-white hover:bg-amber-600 shadow-md transition-transform hover:scale-110"
                                                                title="Remove from Highlights"
                                                            >
                                                                <Star size={12} fill="currentColor" />
                                                            </button>

                                                            <button
                                                                type="button"
                                                                onClick={async (e) => {
                                                                    e.stopPropagation();
                                                                    const ok = await confirmAction({
                                                                        title: 'Delete Story?',
                                                                        message: 'Delete this story permanently from your profile?',
                                                                        confirmLabel: 'Delete',
                                                                        variant: 'danger'
                                                                    });
                                                                    if (ok) {
                                                                        try {
                                                                            await api.profile.deleteStory(hStory.id);
                                                                            const remaining = localStories.filter((s: any) => String(s.id) !== String(hStory.id));
                                                                            setLocalStories(remaining);
                                                                            profile.stories = remaining;
                                                                            toast.success("Story deleted!");
                                                                        } catch (err: any) {
                                                                            toast.error("Failed to delete story");
                                                                        }
                                                                    }
                                                                }}
                                                                className="p-1.5 rounded-full bg-red-600/90 text-white hover:bg-red-700 shadow-md transition-transform hover:scale-110"
                                                                title="Delete Story Permanently"
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <span className="text-[11px] font-bold text-gray-700 dark:text-gray-300 truncate max-w-[64px] sm:max-w-[76px] text-center tracking-tight text-[10px] sm:text-[11px]">
                                                        {hStory.highlightTitle || hStory.caption || hStory.title || `Moment ${idx + 1}`}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    );
                                })()}

                                {showStoryArchive && (
                                    <div className="pt-3 border-t border-purple-200/70 dark:border-purple-800/60 space-y-3 animate-in fade-in duration-200">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                                                <Clock size={13} /> Past Story Archive
                                            </span>
                                            <span className="text-[10px] text-gray-500 dark:text-gray-400">Pin any archived moment to Highlights</span>
                                        </div>
                                        {loadingArchive ? (
                                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                                                {[1, 2, 3].map(n => (
                                                    <div key={n} className="aspect-[9/14] rounded-xl bg-purple-200/40 dark:bg-purple-900/30 animate-pulse" />
                                                ))}
                                            </div>
                                        ) : archiveStories.length === 0 ? (
                                            <p className="text-xs text-gray-500 dark:text-gray-400 py-3 text-center">
                                                No archived stories yet. Past 24h stories will appear here automatically.
                                            </p>
                                        ) : (
                                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                                                {archiveStories.map((st: any) => {
                                                    const isPinned = Boolean(st.isHighlight || st.is_highlight || localStories.some((ls: any) => String(ls.id) === String(st.id) && (ls.isHighlight || ls.is_highlight)));
                                                    return (
                                                        <div key={st.id} className="relative aspect-[9/14] rounded-xl overflow-hidden bg-black group border border-purple-200/60 dark:border-purple-800/60 shadow-sm">
                                                            {st.type === 'video' ? (
                                                                <video src={st.url} className="w-full h-full object-cover" muted playsInline />
                                                            ) : (
                                                                <img src={st.url} alt="Archived story" className="w-full h-full object-cover" loading="lazy" />
                                                            )}
                                                            <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-center justify-between gap-1">
                                                                <span className="text-[9px] text-white/80 font-medium truncate">
                                                                    {st.createdAt ? new Date(st.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' }) : 'Past'}
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    disabled={archivingId === String(st.id)}
                                                                    onClick={() => handlePinArchiveStory(st)}
                                                                    className={`p-1 rounded-full text-white transition-colors cursor-pointer ${
                                                                        isPinned ? 'bg-amber-500' : 'bg-white/25 hover:bg-amber-500'
                                                                    }`}
                                                                    title={isPinned ? 'Pinned to Highlights' : 'Pin to Highlights'}
                                                                >
                                                                    <Star size={11} fill={isPinned ? 'currentColor' : 'none'} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'about' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            
                            {/* Wallet & Coins Balance Card */}
                            <div className="bg-gradient-to-r from-amber-500/10 via-yellow-500/15 to-amber-600/10 p-5 rounded-2xl border border-amber-300/60 dark:border-amber-700/50 flex items-center justify-between gap-4 shadow-sm">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-600 dark:text-amber-300 shrink-0 shadow-inner">
                                        <Coins size={24} className="fill-amber-400 text-amber-600" />
                                    </div>
                                    <div>
                                        <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider">My Coin Balance</div>
                                        <div className="text-2xl font-black text-amber-900 dark:text-amber-100 flex items-center gap-1.5">
                                            <span>{profile.coins || 0}</span>
                                            <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Coins</span>
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => {
                                        if (typeof window !== 'undefined') {
                                            const event = new CustomEvent('open_coin_store');
                                            window.dispatchEvent(event);
                                        }
                                    }}
                                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-500 hover:from-amber-600 hover:to-yellow-600 text-slate-950 font-black text-xs shadow-md active:scale-95 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
                                >
                                    <span>+ Add Coins</span>
                                </button>
                            </div>

                            <div className="bg-gradient-to-br from-indigo-50/90 to-blue-50/80 dark:from-indigo-950/20 dark:to-blue-950/10 p-6 rounded-2xl border border-indigo-100/50 dark:border-indigo-900/30 shadow-sm backdrop-blur-sm relative overflow-hidden">
                                <div className="absolute top-2 right-4 text-6xl text-indigo-200/40 dark:text-indigo-800/20 font-serif pointer-events-none select-none">“</div>
                                <h3 className="font-extrabold text-indigo-950 dark:text-indigo-100 mb-3 text-sm uppercase tracking-wider flex items-center gap-1.5">
                                    <span>✨</span> Personal Bio
                                </h3>
                                <p className="text-indigo-900/90 dark:text-indigo-300 leading-relaxed text-sm sm:text-[15px] font-medium relative z-10 italic">
                                    &ldquo;{profile.aboutMe || "No bio added yet."}&rdquo;
                                </p>
                            </div>

                            {(() => {
                                const guru = profile?.guruCompatibility || profile?.metadata?.guruCompatibility;
                                if (!guru || typeof guru !== 'object') return null;
                                const rows = [
                                    { label: '💍 Marriage View', value: guru.marriageView },
                                    { label: '🕊️ Handling Disagreements', value: guru.conflictStyle },
                                    { label: '⚖️ Career & Family', value: guru.careerFamilyBalance },
                                    { label: '🏡 Everyday Lifestyle', value: guru.lifestyle },
                                    { label: '💬 Communication Style', value: guru.communicationStyle },
                                ].filter(r => r.value);
                                if (rows.length === 0 && !guru.summary) return null;
                                return (
                                    <div className="bg-white dark:bg-gray-900/80 p-5 rounded-2xl border border-purple-200/70 dark:border-purple-900/50 shadow-sm space-y-3.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-lg">🧘</span>
                                                <h4 className="font-extrabold text-sm text-purple-900 dark:text-purple-200">
                                                    AI Guru Compatibility Profile
                                                </h4>
                                            </div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300">
                                                Values
                                            </span>
                                        </div>
                                        <div className="grid sm:grid-cols-2 gap-2.5">
                                            {rows.map((r) => (
                                                <div key={r.label} className="rounded-xl p-3 bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-700/60">
                                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">{r.label}</p>
                                                    <p className="text-xs text-gray-800 dark:text-gray-200 leading-snug">{r.value}</p>
                                                </div>
                                            ))}
                                        </div>
                                        {Array.isArray(guru.topValues) && guru.topValues.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5 pt-1">
                                                {guru.topValues.map((val: string, idx: number) => (
                                                    <span key={idx} className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                                                        ✓ {val}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                        {Array.isArray(guru.dealbreakers) && guru.dealbreakers.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5">
                                                {guru.dealbreakers.map((d: string, idx: number) => (
                                                    <span key={idx} className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/60 dark:border-rose-800/60">
                                                        ✕ {d}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                            <div className="grid grid-cols-2 gap-4">
                                <InfoCard label="Age / Height" value={`${profile.age} Yrs, ${profile.height || "-"}`} />
                                <InfoCard label="Marital Status" value={(!profile.maritalStatus || profile.maritalStatus === "Never Married" || profile.maritalStatus === "Single / Never Married") ? "Single" : profile.maritalStatus} />
                                <InfoCard label="Location" value={formatLocationString(profile.location)} />
                                <InfoCard label="Mother Tongue" value={profile.motherTongue || "-"} />
                                <InfoCard label="Date of Birth" value={profile.dob ? new Date(profile.dob).toLocaleDateString() : "-"} />
                            </div>
                        </div>
                    )}

                    {activeTab === 'personal' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            <div className="bg-purple-50 dark:bg-purple-900/20 p-6 rounded-2xl border border-purple-100 dark:border-purple-900/50">
                                <h3 className="font-bold text-purple-900 dark:text-purple-100 mb-4">Horoscope & Faith</h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <InfoCard label="Religion" value={profile.religion?.faith || profile.religion?.religion || "-"} />
                                    <InfoCard label="Caste" value={profile.religion?.caste || "-"} />
                                    <InfoCard label="Inter-Caste" value={profile.religion?.interCasteOpen || "-"} />
                                    <InfoCard label="Gothra" value={profile.horoscope?.gothra || profile.religion?.gothra || "-"} />
                                    <InfoCard label="Manglik" value={profile.horoscope?.manglik || "-"} />
                                    <InfoCard label="Zodiac" value={profile.horoscope?.zodiacSign ? `${getZodiacSymbol(profile.horoscope.zodiacSign)} ${profile.horoscope.zodiacSign}` : "-"} />
                                    <InfoCard label="Nakshatra" value={profile.horoscope?.nakshatra || "-"} />
                                    <InfoCard label="Time of Birth" value={profile.horoscope?.birthTime || "-"} />
                                    <InfoCard label="Birth Place" value={profile.horoscope?.birthPlace || "-"} />
                                </div>
                            </div>

                            <div className="bg-green-50 dark:bg-green-900/20 p-6 rounded-2xl border border-green-100 dark:border-green-900/50 mt-6">
                                <h3 className="font-bold text-green-900 dark:text-green-100 mb-4">Lifestyle & Interests</h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <InfoCard label="Diet" value={profile.lifestyle?.diet || "-"} />
                                    <InfoCard label="Smoking" value={profile.lifestyle?.smoke || profile.lifestyle?.smoking || "No"} />
                                    <InfoCard label="Drinking" value={profile.lifestyle?.drink || profile.lifestyle?.drinking || "No"} />
                                </div>
                                {(() => {
                                    const safeInterests = Array.isArray(profile.interests) 
                                        ? profile.interests 
                                        : (typeof profile.interests === 'string' 
                                            ? profile.interests.split(',').map((s: string) => s.trim()).filter(Boolean) 
                                            : []);
                                    if (safeInterests.length === 0) return null;
                                    return (
                                        <div className="mt-4">
                                            <div className="text-[10px] uppercase font-bold text-green-700/70 dark:text-green-400/80 mb-2">Interests</div>
                                            <div className="flex flex-wrap gap-2">
                                                {safeInterests.map((tag: string, i: number) => (
                                                    <span key={i} className="bg-white/60 dark:bg-gray-800/60 text-green-800 dark:text-green-300 px-3 py-1 rounded-full text-xs font-medium border border-green-200/50 dark:border-green-800/50 shadow-sm">
                                                        {tag}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>

                            <div className="bg-teal-50 dark:bg-teal-900/20 p-6 rounded-2xl border border-teal-100 dark:border-teal-900/50 mt-6">
                                <h3 className="font-bold text-teal-900 dark:text-teal-100 mb-4">Contact Information</h3>
                                <div className="space-y-3">
                                    <div className="flex justify-between gap-3 items-center">
                                        <span className="text-sm text-teal-800/70 dark:text-teal-400 shrink-0">Phone</span>
                                        <span className="text-sm font-medium text-teal-950 dark:text-teal-300 break-all text-right">{profile.phone || "-"}</span>
                                    </div>
                                    <div className="flex justify-between gap-3 items-center">
                                        <span className="text-sm text-teal-800/70 dark:text-teal-400 shrink-0">Email</span>
                                        <span className="text-sm font-medium text-teal-950 dark:text-teal-300 break-all text-right">{profile.email || "-"}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'career' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            <div className="bg-slate-50 dark:bg-slate-900/40 p-6 rounded-2xl border border-slate-100 dark:border-slate-800/50">
                                <h3 className="font-bold text-slate-900 dark:text-slate-100 mb-4">Career & Education</h3>
                                <div className="grid grid-cols-1 gap-4">
                                    <InfoRow label="Profession" value={profile.career?.profession || "-"} />
                                    <InfoRow label="Company" value={profile.career?.company || "-"} />
                                    <InfoRow label="Education" value={profile.career?.education || "-"} />
                                    <InfoRow label="Degree" value={profile.career?.degree || "-"} />
                                    <InfoRow label="College" value={profile.career?.college || "-"} />
                                    <InfoRow label="Annual Income" value={profile.career?.income || "-"} />
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'family' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            <div className="bg-orange-50 dark:bg-orange-900/20 p-6 rounded-2xl border border-orange-100 dark:border-orange-900/50">
                                <h3 className="font-bold text-orange-900 dark:text-orange-100 mb-4">Family Background</h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <InfoCard label="Family Type" value={profile.family?.type || profile.family?.familyType || "-"} />
                                    <InfoCard label="Values" value={profile.family?.values || profile.family?.familyValues || "-"} />
                                    <InfoCard label="Father" value={profile.family?.fatherOccupation || "-"} />
                                    <InfoCard label="Mother" value={profile.family?.motherOccupation || "-"} />
                                    <InfoCard label="Brothers" value={profile.family?.brothers !== undefined && profile.family?.brothers !== null && profile.family?.brothers !== '' ? String(profile.family.brothers) : "0"} />
                                    <InfoCard label="Sisters" value={profile.family?.sisters !== undefined && profile.family?.sisters !== null && profile.family?.sisters !== '' ? String(profile.family.sisters) : "0"} />
                                    <InfoCard label="Native Place" value={profile.family?.nativePlace || profile.location?.city || "-"} />
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'preferences' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            {(() => {
                                const exp = profile.expectations || (profile.prompt && profile.prompt !== profile.aboutMe ? profile.prompt : null);
                                return exp ? (
                                <div className="bg-indigo-50/50 dark:bg-indigo-900/30 p-6 rounded-2xl border border-indigo-100 dark:border-indigo-800/50 mb-4">
                                    <h3 className="font-bold text-indigo-900 dark:text-indigo-100 mb-2 flex items-center gap-2">
                                        <span className="text-xl">💭</span> Expectations
                                    </h3>
                                    <p className="text-indigo-800 dark:text-indigo-300 text-sm italic leading-relaxed">
                                        &ldquo;{exp}&rdquo;
                                    </p>
                                </div>
                                ) : null;
                            })()}
                            <div className="bg-indigo-50 dark:bg-indigo-900/20 p-6 rounded-2xl border border-indigo-100 dark:border-indigo-800/50">
                                <h3 className="font-bold text-indigo-900 dark:text-indigo-100 mb-4">Basic Preferences</h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <InfoCard label="Age Range" value={profile.partnerPreferences?.ageRange || "Any"} />
                                    <InfoCard label="Height Range" value={profile.partnerPreferences?.heightRange || "Any"} />
                                    <InfoCard label="Min Income" value={profile.partnerPreferences?.income || "Any"} />
                                    <InfoCard label="Preferred Location" value={profile.partnerPreferences?.location || "Any"} />
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Fullscreen Image Overlay (Zoom) */}
            {/* Fullscreen Image Overlay (Zoom) */}
            {isFullscreen && (
                <div
                    className="fixed inset-0 z-[20000] bg-black flex items-center justify-center animate-in fade-in zoom-in duration-200"
                    onClick={() => setIsFullscreen(false)}
                >
                    <button
                        aria-label="Close zoomed photo"
                        className="absolute top-[max(1rem,calc(env(safe-area-inset-top,0px)+0.75rem))] right-4 z-50 text-white p-3 bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-full transition-all"
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsFullscreen(false);
                        }}
                    >
                        <X size={24} />
                    </button>
                    <img
                        src={photos[currentPhotoIndex]}
                        alt="Zoomed Profile"
                        className="w-full h-full object-contain cursor-zoom-out"
                        onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.onerror = () => { target.onerror = null; target.src = '/avatar-fallback.svg'; };
                            target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(profile.name || 'User')}`;
                        }}
                    />
                </div>
            )}

            {/* Story Highlight Viewer Modal */}
            {activeHighlightSet && (
                <StoryModal
                    stories={activeHighlightSet.stories}
                    initialIndex={activeHighlightSet.initialIndex}
                    user={activeHighlightSet.user}
                    currentUser={profile}
                    onClose={() => setActiveHighlightSet(null)}
                    onDelete={async (storyId) => {
                        await api.profile.deleteStory(storyId);
                        const remaining = localStories.filter((s: any) => String(s.id) !== String(storyId));
                        setLocalStories(remaining);
                        profile.stories = remaining;
                        toast.success("Story deleted!");
                    }}
                    onHighlightToggle={async (storyId, isHighlight, highlightTitle) => {
                        const updated = localStories.map((s: any) =>
                            String(s.id) === String(storyId)
                                ? { ...s, isHighlight, is_highlight: isHighlight, ...(highlightTitle !== undefined ? { highlightTitle } : {}) }
                                : s
                        );
                        setLocalStories(updated);
                        profile.stories = updated;
                    }}
                />
            )}
        </div>
    );
}

// Helpers
const safeDisplayValue = (val: any): string => {
    if (val === null || val === undefined) return "-";
    if (typeof val === "string") return val.trim() || "-";
    if (typeof val === "number") return String(val);
    if (typeof val === "boolean") return val ? "Yes" : "No";
    if (typeof val === "object") {
        if (Array.isArray(val)) return val.map(safeDisplayValue).filter(Boolean).join(", ") || "-";
        if (val.city || val.state || val.country) {
            return formatLocationString(val) || "-";
        }
        if (val.name || val.title || val.profession || val.label) {
            return String(val.name || val.title || val.profession || val.label);
        }
        try {
            return Object.values(val).filter(v => typeof v !== "object").join(", ") || "-";
        } catch (_) {
            return "-";
        }
    }
    return String(val);
};

const InfoCard = ({ label, value }: any) => (
    <div className="bg-gray-50 dark:bg-gray-800/40 p-4 rounded-xl border border-gray-100/80 dark:border-gray-800/80 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 group">
        <div className="text-[9px] uppercase font-bold text-gray-400 dark:text-gray-500 tracking-wider mb-1">{label}</div>
        <div className="font-bold text-gray-800 dark:text-gray-200 text-sm sm:text-base group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors break-words">{safeDisplayValue(value)}</div>
    </div>
);

const InfoRow = ({ label, value }: any) => (
    <div className="flex justify-between items-center py-3 border-b border-gray-100 dark:border-gray-800/50 last:border-0">
        <span className="text-gray-500 dark:text-gray-400 text-sm">{label}</span>
        <span className="font-medium text-gray-900 dark:text-gray-100 text-sm">{safeDisplayValue(value)}</span>
    </div>
);
