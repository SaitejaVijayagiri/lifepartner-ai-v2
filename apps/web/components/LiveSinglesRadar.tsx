'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Radio, Sparkles, Send, Heart, Flame, MessageCircle, Zap, HelpCircle, X, ShieldCheck, Clock, RefreshCw, Eye } from 'lucide-react';
import { useSocket } from '@/context/SocketContext';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { notifyIfPhotoRequired } from '@/lib/photoRequirement';
import { isProfilePhotoBlurred, isPlaceholderPhoto, isProfileVerified } from '@/lib/utils';
import VerificationBadge from './VerificationBadge';
import { growthTracker } from '@/lib/growthTracker';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function parseTimestampMs(val: unknown): number {
    if (!val) return NaN;
    const ms = new Date(String(val)).getTime();
    return Number.isFinite(ms) ? ms : NaN;
}

function isJoinedTodayMember(m: any): boolean {
    if (!m) return false;
    if (m.isNewToday === true) return true;
    const createdMs = parseTimestampMs(m.created_at);
    if (!Number.isFinite(createdMs)) return false;
    const ageMs = Date.now() - createdMs;
    return ageMs >= -60_000 && ageMs <= TWENTY_FOUR_HOURS_MS;
}

function getLatestActivityMs(m: any): number {
    if (!m) return 0;
    const candidates = [m.last_seen_at, m.last_active_at, m.created_at];
    let latest = 0;
    for (const c of candidates) {
        const ms = parseTimestampMs(c);
        if (Number.isFinite(ms) && ms > latest) latest = ms;
    }
    return latest;
}

function formatRadarPresenceLabel(m: any, isLive: boolean, isToday: boolean): string {
    if (isLive) return 'Live Now';
    if (isJoinedTodayMember(m)) {
        const createdMs = parseTimestampMs(m?.created_at);
        if (Number.isFinite(createdMs) && (Date.now() - createdMs) <= 3 * 60 * 60 * 1000) {
            return 'Just Joined';
        }
        return 'New Today';
    }
    if (isToday) {
        const lastMs = getLatestActivityMs(m);
        if (lastMs > 0) {
            const diffMin = Math.max(0, Math.floor((Date.now() - lastMs) / 60_000));
            if (diffMin < 5) return 'Active Now';
            if (diffMin < 60) return `Active ${diffMin}m ago`;
            const diffHr = Math.floor(diffMin / 60);
            if (diffHr < 24) return `Active ${diffHr}h ago`;
        }
        return 'Active Today';
    }
    return m?.score ? `${m.score}% Match` : 'Match';
}

function memberHasRealPhoto(m: any): boolean {
    if (!m) return false;
    if (typeof m.hasValidPhoto === 'boolean') return m.hasValidPhoto;
    const primary = m.photoUrl || m.avatar_url || (Array.isArray(m.photos) ? m.photos[0] : '');
    return Boolean(primary && !isPlaceholderPhoto(primary));
}

interface LiveSinglesRadarProps {
    matches: any[];
    currentUserId?: string;
    currentUser?: any;
    onViewProfile?: (profile: any) => void;
    onOpenChat?: (conn: any) => void;
}

export default function LiveSinglesRadar({
    matches = [],
    currentUserId,
    currentUser,
    onViewProfile,
    onOpenChat
}: LiveSinglesRadarProps) {
    const { socket, onlineUsers = [] } = useSocket() as any;
    const toast = useToast();
    const router = useRouter();
    const [wavedIds, setWavedIds] = useState<Set<string>>(new Set());
    const [fetchedOnlineMembers, setFetchedOnlineMembers] = useState<any[]>([]);
    const [fetchedActiveTodayMembers, setFetchedActiveTodayMembers] = useState<any[]>([]);
    const [recentlyOfflineIds, setRecentlyOfflineIds] = useState<Set<string>>(new Set());
    const [showHelpModal, setShowHelpModal] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [activeTab, setActiveTab] = useState<'live' | 'recent'>('live');
    const [isRefreshing, setIsRefreshing] = useState(false);
    const userSelectedTabRef = useRef(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    // Close on Escape key
    useEffect(() => {
        if (!showHelpModal) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowHelpModal(false);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [showHelpModal]);

    const myId = currentUserId || currentUser?.id;

    // 1. Fetch verified live online & active-today members directly from /matches/online-now
    const loadOnlineMembers = useCallback(async () => {
        try {
            setIsRefreshing(true);
            const data: any = await api.matches.getOnlineNow();
            const nextOnline = Array.isArray(data?.onlineMembers) ? data.onlineMembers : null;
            const nextActiveToday = Array.isArray(data?.activeTodayMembers) ? data.activeTodayMembers : null;
            if (nextOnline) {
                setFetchedOnlineMembers(nextOnline);
                setRecentlyOfflineIds(new Set());
            }
            if (nextActiveToday) {
                setFetchedActiveTodayMembers(nextActiveToday);
            }
            if (nextOnline || nextActiveToday) {
                try {
                    localStorage.removeItem('live_singles_radar_cache');
                    localStorage.removeItem('live_singles_radar_cache_v2');
                    localStorage.setItem('live_singles_radar_cache_v3', JSON.stringify({
                        onlineMembers: nextOnline || [],
                        activeTodayMembers: nextActiveToday || [],
                        ts: Date.now()
                    }));
                } catch (_) {}
            }
        } catch (e) {
            // Soft fail
        } finally {
            setIsRefreshing(false);
        }
    }, []);

    useEffect(() => {
        // PERF: Instant hydration from fresh local cache (strict TTL prevents stale online status)
        try {
            localStorage.removeItem('live_singles_radar_cache');
            localStorage.removeItem('live_singles_radar_cache_v2');
            const cached = localStorage.getItem('live_singles_radar_cache_v3');
            if (cached) {
                const parsed = JSON.parse(cached);
                const ageMs = typeof parsed?.ts === 'number' ? (Date.now() - parsed.ts) : Infinity;
                if (ageMs >= 0 && ageMs < 60_000 && Array.isArray(parsed?.onlineMembers) && parsed.onlineMembers.length > 0) {
                    setFetchedOnlineMembers(parsed.onlineMembers);
                }
                if (ageMs >= 0 && ageMs < 5 * 60_000 && Array.isArray(parsed?.activeTodayMembers) && parsed.activeTodayMembers.length > 0) {
                    setFetchedActiveTodayMembers(parsed.activeTodayMembers);
                }
            }
        } catch (_) {}

        loadOnlineMembers();
        const interval = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            loadOnlineMembers();
        }, 45000);

        const handleVisibility = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                loadOnlineMembers();
            }
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleVisibility);
        }
        return () => {
            clearInterval(interval);
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', handleVisibility);
            }
        };
    }, [loadOnlineMembers]);

    useEffect(() => {
        if (socket?.connected) {
            loadOnlineMembers();
        }
    }, [socket?.connected, loadOnlineMembers]);

    // 2. Real-time Socket Listeners: incoming Live Waves & instant offline tracking
    useEffect(() => {
        if (!socket) return;

        const handleIncomingWave = (_data: any) => {
            // NotificationToastBanner displays the live wave toast & chime to avoid duplicate alerts
        };
        const handleUserOffline = (offlineUserId: string) => {
            if (!offlineUserId) return;
            setRecentlyOfflineIds(prev => {
                const next = new Set(prev);
                next.add(offlineUserId);
                return next;
            });
        };
        const handleUserOnline = (onlineUserId: string) => {
            if (!onlineUserId) return;
            setRecentlyOfflineIds(prev => {
                if (!prev.has(onlineUserId)) return prev;
                const next = new Set(prev);
                next.delete(onlineUserId);
                return next;
            });
        };

        socket.on('live_wave_received', handleIncomingWave);
        socket.on('userOffline', handleUserOffline);
        socket.on('userOnline', handleUserOnline);
        return () => {
            socket.off('live_wave_received', handleIncomingWave);
            socket.off('userOffline', handleUserOffline);
            socket.off('userOnline', handleUserOnline);
        };
    }, [socket, toast]);

    const onlineSet = useMemo(() => {
        return new Set(Array.isArray(onlineUsers) ? onlineUsers : []);
    }, [onlineUsers]);

    // 3. Genuine Live Singles (from authoritative /matches/online-now + real-time socket onlineUsers)
    const liveSingles = useMemo(() => {
        const liveMap = new Map<string, any>();

        // (a) Members confirmed live from /matches/online-now
        (Array.isArray(fetchedOnlineMembers) ? fetchedOnlineMembers : []).forEach(m => {
            if (!m) return;
            const mId = m.id || m.userId || m.user_id;
            if (!mId || mId === myId || recentlyOfflineIds.has(mId)) return;
            liveMap.set(mId, { ...m, isLiveNow: true });
        });

        // (b) Candidate matches or active-today members who just came online via WebSocket
        [...(Array.isArray(fetchedActiveTodayMembers) ? fetchedActiveTodayMembers : []), ...(Array.isArray(matches) ? matches : [])].forEach(m => {
            if (!m) return;
            const mId = m.id || m.userId || m.user_id;
            if (!mId || mId === myId || recentlyOfflineIds.has(mId)) return;
            if (onlineSet.has(mId) && !liveMap.has(mId)) {
                liveMap.set(mId, { ...m, isLiveNow: true });
            }
        });

        return Array.from(liveMap.values());
    }, [fetchedOnlineMembers, fetchedActiveTodayMembers, matches, onlineSet, recentlyOfflineIds, myId]);

    // Helper to check if user has verified activity or joined within the past 24 hours
    const isActivelyActiveToday = useCallback((m: any) => {
        if (!m) return false;
        if (isJoinedTodayMember(m)) return true;
        const latestMs = getLatestActivityMs(m);
        if (latestMs <= 0) return false;
        const ageMs = Date.now() - latestMs;
        return ageMs >= -60_000 && ageMs <= TWENTY_FOUR_HOURS_MS;
    }, []);

    // 4. Truly Active Today (Live Now + Active in past 24h) & Newly Joined vs Top Compatible Matches
    const { activeTodaySingles, recommendedSingles } = useMemo(() => {
        const liveIds = new Set<string>(
            liveSingles.map(m => m.id || m.userId || m.user_id).filter(Boolean)
        );

        const activeMap = new Map<string, any>();
        const addIfActive = (m: any, forceLive = false) => {
            if (!m) return;
            const mId = m.id || m.userId || m.user_id;
            if (!mId || mId === myId) return;
            const memberIsLive = forceLive || liveIds.has(mId);
            if (!memberIsLive && !isActivelyActiveToday(m)) return;

            const existing = activeMap.get(mId);
            if (!existing) {
                activeMap.set(mId, memberIsLive ? { ...m, isLiveNow: true } : m);
            } else {
                // Keep whichever copy has richer photos / newer timestamp while preserving live status
                const mergedLast = Math.max(getLatestActivityMs(existing), getLatestActivityMs(m));
                activeMap.set(mId, {
                    ...m,
                    ...existing,
                    isLiveNow: Boolean(existing.isLiveNow || memberIsLive),
                    photos: (Array.isArray(existing.photos) && existing.photos.length > 0) ? existing.photos : (m.photos || []),
                    photoUrl: memberHasRealPhoto(existing) ? existing.photoUrl : (m.photoUrl || existing.photoUrl),
                    last_seen_at: mergedLast > 0 ? new Date(mergedLast).toISOString() : (existing.last_seen_at || m.last_seen_at),
                    isNewToday: Boolean(existing.isNewToday || m.isNewToday)
                });
            }
        };

        // Everyone online right now is genuinely active today — show them first in Active Today too
        liveSingles.forEach(m => addIfActive(m, true));
        (Array.isArray(fetchedActiveTodayMembers) ? fetchedActiveTodayMembers : []).forEach(m => addIfActive(m, false));
        (Array.isArray(matches) ? matches : []).forEach(m => addIfActive(m, false));

        const activeToday = Array.from(activeMap.values())
            .sort((a, b) => {
                const liveA = Number(Boolean(a.isLiveNow));
                const liveB = Number(Boolean(b.isLiveNow));
                if (liveA !== liveB) return liveB - liveA;
                const tA = getLatestActivityMs(a);
                const tB = getLatestActivityMs(b);
                if (Math.abs(tB - tA) > 60_000) return tB - tA;
                const photoA = Number(memberHasRealPhoto(a));
                const photoB = Number(memberHasRealPhoto(b));
                if (photoA !== photoB) return photoB - photoA;
                return tB - tA;
            })
            .slice(0, 30);

        const recommended = (Array.isArray(matches) ? matches : [])
            .filter(m => {
                if (!m) return false;
                const mId = m.id || m.userId || m.user_id;
                return Boolean(mId && mId !== myId && !liveIds.has(mId));
            })
            .slice(0, 12);

        return {
            activeTodaySingles: activeToday,
            recommendedSingles: recommended
        };
    }, [fetchedActiveTodayMembers, matches, liveSingles, myId, isActivelyActiveToday]);

    // Auto-select the richest active presence tab unless user manually toggled
    useEffect(() => {
        if (userSelectedTabRef.current) return;
        if (liveSingles.length > 0) {
            setActiveTab('live');
        } else if (activeTodaySingles.length > 0) {
            setActiveTab('recent');
        }
    }, [liveSingles.length, activeTodaySingles.length]);

    const hasActiveToday = activeTodaySingles.length > 0;
    const secondaryList = hasActiveToday ? activeTodaySingles : recommendedSingles;
    const isSecondaryActiveToday = hasActiveToday;

    const handleWave = async (e: React.MouseEvent, match: any, isLive: boolean) => {
        e.stopPropagation();
        const mId = match.id || match.userId || match.user_id;
        if (!mId) return;

        // If already connected, open chat directly instead of sending duplicate request
        const isConnected = Boolean(match.isConnected || match.match_status === 'connected' || match.match_status === 'accepted');
        if (isConnected && onOpenChat) {
            onOpenChat(match);
            return;
        }

        if (wavedIds.has(mId)) return;

        // Track wave attempt optimistically, then persist before broadcasting/notifying
        setWavedIds(prev => new Set(prev).add(mId));
        const name = match.name || match.full_name || 'your match';

        try {
            await api.interactions.sendInterest(mId);
            growthTracker.trackFeature('live_radar', isLive ? 'wave_live_user' : 'wave_active_user', {}, 15_000);
            try {
                if (socket && socket.connected) {
                    socket.emit('live_wave', {
                        toUserId: mId,
                        senderName: currentUser?.full_name || currentUser?.name || 'Someone',
                        senderPhoto: currentUser?.photoUrl || currentUser?.avatar_url || ''
                    });
                }
            } catch (sockErr) {
                console.error('[LiveSinglesRadar] socket emit failed', sockErr);
            }
            if (isLive) {
                toast.success(`👋 Live Wave sent to ${name}! They are online right now.`);
            } else {
                toast.success(`👋 Wave sent to ${name}! They'll see your wave when they check notifications.`);
            }
        } catch (err: any) {
            setWavedIds(prev => {
                const next = new Set(prev);
                next.delete(mId);
                return next;
            });
            if (!notifyIfPhotoRequired(err, toast, () => router.push('/dashboard?tab=profile'))) {
                toast.error(err?.message || 'Could not send wave. Please try again.');
            }
        }
    };

    // If no live users and no secondary matches exist, hide component
    if (liveSingles.length === 0 && secondaryList.length === 0) return null;

    const hasLiveUsers = liveSingles.length > 0;
    const currentList = activeTab === 'live' ? liveSingles : secondaryList;

    return (
        <div className="relative rounded-3xl bg-gradient-to-r from-indigo-50/95 via-purple-50/90 to-slate-50/95 dark:from-slate-900 dark:via-indigo-950 dark:to-slate-900 border border-indigo-200/80 dark:border-indigo-500/30 p-4 sm:p-5 shadow-xl overflow-hidden backdrop-blur-md">
            {/* Top glowing radar beam line */}
            <div className={`absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent ${hasLiveUsers ? 'via-emerald-400' : 'via-indigo-400'} to-transparent animate-pulse`} />

            {/* Header: Title, Real-Time Presence Badge & Tab Toggles */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3 px-1">
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="relative flex h-3 w-3">
                        {hasLiveUsers ? (
                            <>
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                            </>
                        ) : (
                            <>
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-60"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-indigo-500"></span>
                            </>
                        )}
                    </span>
                    <h3 className="text-xs sm:text-sm font-black text-gray-900 dark:text-white tracking-wide uppercase flex items-center gap-2">
                        <span>Live Radar</span>
                    </h3>

                    {/* Presence Mode Switcher (Live Now vs Active Today / Recommended) */}
                    <div className="flex items-center bg-white/70 dark:bg-slate-800/80 border border-indigo-200/80 dark:border-indigo-500/30 rounded-full p-0.5 shadow-sm text-[11px] font-bold">
                        <button
                            type="button"
                            onClick={() => {
                                userSelectedTabRef.current = true;
                                setActiveTab('live');
                                growthTracker.trackFeature('live_radar', 'switch_tab_live', {}, 300_000);
                            }}
                            className={`px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${
                                activeTab === 'live'
                                    ? hasLiveUsers
                                        ? 'bg-emerald-600 text-white shadow-sm'
                                        : 'bg-indigo-600 text-white shadow-sm'
                                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                            }`}
                        >
                            <span>⚡ Live Now</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                activeTab === 'live'
                                    ? 'bg-white/20 text-white'
                                    : hasLiveUsers
                                        ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-gray-100 dark:bg-slate-700 text-gray-500 dark:text-gray-400'
                            }`}>
                                {liveSingles.length}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                userSelectedTabRef.current = true;
                                setActiveTab('recent');
                                growthTracker.trackFeature('live_radar', 'switch_tab_active_today', {}, 300_000);
                            }}
                            className={`px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${
                                activeTab === 'recent'
                                    ? hasActiveToday
                                        ? 'bg-amber-600 text-white shadow-sm'
                                        : 'bg-purple-600 text-white shadow-sm'
                                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                            }`}
                        >
                            {hasActiveToday ? (
                                <Clock size={11} className={activeTab === 'recent' ? 'text-white' : 'text-amber-500'} />
                            ) : (
                                <Sparkles size={11} className={activeTab === 'recent' ? 'text-white' : 'text-purple-500'} />
                            )}
                            <span>{hasActiveToday ? 'Active Today' : 'Recommended'}</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                activeTab === 'recent'
                                    ? 'bg-white/20 text-white'
                                    : hasActiveToday
                                        ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                        : 'bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300'
                            }`}>
                                {secondaryList.length}
                            </span>
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                        type="button"
                        onClick={() => {
                            growthTracker.trackFeature('live_radar', 'manual_rescan', {}, 60_000);
                            loadOnlineMembers();
                        }}
                        disabled={isRefreshing}
                        className="text-[11px] text-gray-600 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-white bg-white/70 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 px-2 py-1 rounded-full font-semibold flex items-center gap-1 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                        title="Rescan radar"
                    >
                        <RefreshCw size={11} className={isRefreshing ? 'animate-spin text-indigo-500' : ''} />
                        <span className="hidden sm:inline">Rescan</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setShowHelpModal(true);
                            growthTracker.trackFeature('live_radar', 'what_is_wave', {}, 600_000);
                        }}
                        className="text-[11px] text-indigo-700 dark:text-indigo-300 hover:text-indigo-900 dark:hover:text-white bg-indigo-100/80 dark:bg-indigo-500/15 hover:bg-indigo-200 dark:hover:bg-indigo-500/25 border border-indigo-300 dark:border-indigo-500/30 px-2.5 py-1 rounded-full font-bold flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                        title="What is Live Wave?"
                    >
                        <HelpCircle size={12} className="text-indigo-600 dark:text-indigo-400" />
                        <span>What is Wave?</span>
                    </button>
                    <span className="text-[10px] text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/20 px-2 py-0.5 rounded-full font-bold hidden sm:inline shadow-sm">
                        100% Free
                    </span>
                </div>
            </div>

            {/* View 1: When Live Now Tab is selected but 0 users are currently live */}
            {activeTab === 'live' && liveSingles.length === 0 ? (
                <div className="p-4 sm:p-6 rounded-2xl bg-white/80 dark:bg-slate-900/70 border border-indigo-100 dark:border-indigo-500/20 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="relative flex items-center justify-center">
                        <div className="w-14 h-14 rounded-full border-2 border-dashed border-indigo-400/50 dark:border-indigo-500/40 animate-spin" style={{ animationDuration: '8s' }} />
                        <div className="absolute inset-0 flex items-center justify-center">
                            <Radio size={22} className="text-indigo-600 dark:text-indigo-400 animate-pulse" />
                        </div>
                    </div>
                    <div>
                        <h4 className="font-black text-xs sm:text-sm text-gray-900 dark:text-white">
                            Radar Active & Scanning
                        </h4>
                        <p className="text-[11px] text-gray-600 dark:text-gray-400 max-w-md mx-auto mt-0.5">
                            No other singles are connected right this second. When someone logs in nearby, their live beacon will pop up here instantly!
                        </p>
                    </div>
                    {secondaryList.length > 0 && (
                        <div className="flex items-center gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => {
                                    userSelectedTabRef.current = true;
                                    setActiveTab('recent');
                                }}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold text-white shadow-sm flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                                    hasActiveToday
                                        ? 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700'
                                        : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700'
                                }`}
                            >
                                {hasActiveToday ? <Clock size={13} /> : <Sparkles size={13} />}
                                <span>
                                    {hasActiveToday
                                        ? `Wave to Singles Active Today (${activeTodaySingles.length})`
                                        : `Explore Recommended Matches (${recommendedSingles.length})`}
                                </span>
                            </button>
                        </div>
                    )}
                </div>
            ) : (
                /* View 2: Horizontal Scrollable Carousel (Live Now OR Active Today / Recommended) */
                <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1 pt-1 -mx-1 px-1">
                    {currentList.map((match, idx) => {
                        const mId = match.id || match.userId || match.user_id || idx;
                        const pName = match.name || match.full_name || 'Member';
                        const firstName = pName.split(' ')[0];
                        const photo = match.photoUrl || (Array.isArray(match.photos) ? match.photos[0] : '') || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(pName)}`;
                        const isWaved = wavedIds.has(mId) || Boolean(match.isWaved) || match.match_status === 'pending';
                        const isConnected = Boolean(match.isConnected || match.match_status === 'connected' || match.match_status === 'accepted');
                        const isPhotoBlurred = isProfilePhotoBlurred(match, currentUser, isConnected || undefined);
                        const age = match.age || 25;
                        const city = match.city || (typeof match.location === 'string' ? match.location.split(',')[0] : 'Nearby');
                        const isLive = activeTab === 'live' || Boolean(match.isLiveNow) || (typeof mId === 'string' && onlineSet.has(mId) && !recentlyOfflineIds.has(mId));
                        const isNewToday = !isLive && isJoinedTodayMember(match);
                        const isToday = !isLive && isActivelyActiveToday(match);
                        const presenceLabel = formatRadarPresenceLabel(match, isLive, isToday);

                        return (
                            <div
                                key={mId}
                                onClick={() => {
                                    growthTracker.trackFeature('live_radar', 'view_profile_card', { isLive }, 120_000);
                                    if (onViewProfile) onViewProfile(match);
                                }}
                                className="group flex flex-col items-center shrink-0 w-24 sm:w-28 p-2 rounded-2xl bg-white/95 hover:bg-indigo-50/90 dark:bg-slate-800/60 dark:hover:bg-indigo-950/50 border border-gray-200/90 dark:border-slate-700/60 hover:border-indigo-400/80 transition-all duration-300 hover:-translate-y-1 cursor-pointer select-none shadow-sm"
                            >
                                <div className="relative mb-2">
                                    <div
                                        className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden border-2 shadow-md group-hover:scale-105 transition-transform ${
                                            isLive
                                                ? 'border-emerald-400/90'
                                                : isNewToday
                                                    ? 'border-teal-400/90'
                                                    : isToday
                                                        ? 'border-amber-400/80'
                                                        : 'border-purple-400/80'
                                        }`}
                                    >
                                        <img
                                            src={photo}
                                            alt={pName}
                                            className={`w-full h-full object-cover ${isPhotoBlurred ? 'blur-lg scale-110' : ''}`}
                                            loading="lazy"
                                        />
                                        {isPhotoBlurred && (
                                            <div className="absolute inset-0 bg-black/35 flex items-center justify-center text-white text-sm">🔒</div>
                                        )}
                                    </div>
                                    {/* Presence Dot: Emerald pulse for Live, Teal star for New Today, Amber clock for Active Today, Purple sparkle for Recommended */}
                                    {isLive ? (
                                        <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 border-2 border-white dark:border-slate-900 rounded-full shadow-sm">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                        </span>
                                    ) : isNewToday ? (
                                        <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-teal-500 border-2 border-white dark:border-slate-900 rounded-full shadow-sm flex items-center justify-center text-[7px] text-white font-black" title="Joined today">
                                            ★
                                        </span>
                                    ) : isToday ? (
                                        <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-amber-500 border-2 border-white dark:border-slate-900 rounded-full shadow-sm flex items-center justify-center text-[7px] text-white font-black" title="Active today">
                                            🕒
                                        </span>
                                    ) : (
                                        <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-purple-500 border-2 border-white dark:border-slate-900 rounded-full shadow-sm flex items-center justify-center text-[7px] text-white font-black" title="Recommended Match">
                                            ✨
                                        </span>
                                    )}
                                </div>

                                <p className="text-xs font-bold text-gray-900 dark:text-white text-center truncate w-full flex items-center justify-center gap-0.5">
                                    <span className="truncate">{firstName}</span>
                                    {isProfileVerified(match) && <VerificationBadge size={12} interactive={false} />}
                                </p>
                                
                                <p className="text-[10px] text-gray-500 dark:text-gray-400 text-center truncate w-full">
                                    {age} • {city}
                                </p>

                                <span className={`text-[10px] font-extrabold uppercase tracking-wide px-1.5 py-0.2 rounded-full mt-1 max-w-full truncate ${
                                    isLive
                                        ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                        : isNewToday
                                            ? 'bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300'
                                            : isToday
                                                ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                                : 'bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300'
                                }`}>
                                    {presenceLabel}
                                </span>

                                <button
                                    type="button"
                                    onClick={(e) => handleWave(e, match, isLive)}
                                    className={`mt-2 w-full py-1.5 rounded-xl text-[10px] font-black tracking-tight transition-all active:scale-90 flex items-center justify-center gap-1 cursor-pointer ${
                                        isConnected
                                            ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm'
                                            : isWaved
                                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40'
                                                : isLive
                                                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-sm hover:shadow-indigo-500/25'
                                                    : isToday
                                                        ? 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white shadow-sm'
                                                        : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-sm'
                                    }`}
                                >
                                    <span>{isConnected ? 'Chat' : isWaved ? 'Waved' : 'Wave'}</span>
                                    <span>{isConnected ? '💬' : isWaved ? '✨' : '👋'}</span>
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Helper Info Modal explaining "What is Wave?" — Mounted directly to document.body to prevent parent container clipping */}
            {showHelpModal && mounted && createPortal(
                <div 
                    onClick={() => setShowHelpModal(false)}
                    className="fixed inset-0 z-[99999] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
                >
                    <div 
                        onClick={(e) => e.stopPropagation()}
                        className="relative w-full max-w-sm mx-auto bg-white dark:bg-gray-900 border border-indigo-200 dark:border-indigo-500/40 rounded-3xl p-5 sm:p-6 text-gray-900 dark:text-white shadow-2xl max-h-[88vh] overflow-y-auto no-scrollbar space-y-4 animate-in zoom-in-95 duration-200"
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xl shadow-md shadow-indigo-500/30 text-white">
                                    👋
                                </div>
                                <div>
                                    <h4 className="font-black text-base text-gray-900 dark:text-white">What is Live Wave?</h4>
                                    <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider">100% Free • Instant Ping</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowHelpModal(false)}
                                className="p-1.5 rounded-full bg-gray-100 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/20 text-gray-500 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white transition-colors cursor-pointer"
                                title="Close"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="space-y-2.5 text-xs text-gray-700 dark:text-gray-300">
                            <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-500/25 space-y-1">
                                <p className="font-bold text-indigo-950 dark:text-white flex items-center gap-1.5">
                                    <span>⚡ Instant Alert to Live Singles</span>
                                </p>
                                <p className="text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                                    When someone is marked <strong>Live Now</strong> with a green beacon, tapping <strong>Wave 👋</strong> delivers an instant real-time ping directly to their screen.
                                </p>
                            </div>

                            <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/25 space-y-1">
                                <p className="font-bold text-amber-950 dark:text-white flex items-center gap-1.5">
                                    <span>🕒 Wave to Active Today Members</span>
                                </p>
                                <p className="text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                                    If someone was active earlier today, waving leaves an interest request so they are notified the moment they check back in.
                                </p>
                            </div>

                            <div className="p-3.5 rounded-2xl bg-purple-50/80 dark:bg-slate-800/80 border border-purple-200 dark:border-slate-700/60 space-y-1">
                                <p className="font-bold text-purple-950 dark:text-white flex items-center gap-1.5">
                                    <span>💖 Zero-Pressure Icebreaker</span>
                                </p>
                                <p className="text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                                    No need to think of a pickup line! If they wave back or accept, an instant private chat unlocks immediately so you can start talking.
                                </p>
                            </div>

                            <div className="p-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/25 text-center">
                                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-bold">
                                    ✓ Waving never spends coins — it is always 100% free!
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setShowHelpModal(false)}
                            className="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-xs shadow-lg shadow-indigo-500/30 active:scale-98 transition-all cursor-pointer"
                        >
                            Got It, Start Waving!
                        </button>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
}
