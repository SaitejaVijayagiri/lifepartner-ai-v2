'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Plus, Play, Lock, Camera, Image as ImageIcon, Type, Zap, X } from 'lucide-react';
import { fetchAPI, api } from '@/lib/api';
import dynamic from 'next/dynamic';
import { useToast } from '@/components/ui/Toast';
import { filterActive24hStories, isProfilePhotoBlurred } from '@/lib/utils';

const StoryCreator = dynamic(() => import('@/components/StoryCreator'), { ssr: false });

interface StoriesFeedProps {
    currentUser: any;
    setCurrentUser: React.Dispatch<React.SetStateAction<any>>;
    onOpenStory: (storySet: {
        user: any;
        stories: any[];
        initialIndex?: number;
        userQueue?: { user: any; stories: any[]; initialIndex?: number }[];
        initialQueueIndex?: number;
    }) => void;
    onOpenInstantSnap?: () => void;
}

export default function StoriesFeed({ currentUser, setCurrentUser, onOpenStory, onOpenInstantSnap }: StoriesFeedProps) {
    const [storyFeed, setStoryFeed] = useState<any[]>([]);
    const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(() => {
        if (typeof window === 'undefined') return new Set();
        try {
            const saved = localStorage.getItem('viewed_story_ids_v1');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) return new Set(parsed.map(String));
            }
        } catch (_) {}
        return new Set();
    });
    const [storyFiles, setStoryFiles] = useState<File[] | null>(null);
    const [storyPreviewUrls, setStoryPreviewUrls] = useState<string[] | null>(null);
    const [isTextModeCreate, setIsTextModeCreate] = useState(false);
    const [showCreateSheet, setShowCreateSheet] = useState(false);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const cameraInputRef = useRef<HTMLInputElement | null>(null);
    const toast = useToast();

    const fetchStories = async (force = false) => {
        try {
            const res = await api.profile.getStoryFeed(force);
            if (res.feed && Array.isArray(res.feed)) {
                const validFeed = res.feed
                    .map((u: any) => ({ ...u, stories: filterActive24hStories(u.stories) }))
                    .filter((u: any) => u.stories.length > 0);
                setStoryFeed(validFeed);
                try {
                    localStorage.setItem('stories_feed_cache_v1', JSON.stringify({ feed: validFeed, ts: Date.now() }));
                } catch (_) {}
            }
        } catch {}
    };

    useEffect(() => {
        // PERF: Instant 0ms hydration from cache before network roundtrip (with 24h filter guard)
        try {
            const cached = localStorage.getItem('stories_feed_cache_v1');
            if (cached) {
                const { feed } = JSON.parse(cached);
                if (Array.isArray(feed) && feed.length > 0) {
                    const validFeed = feed
                        .map((u: any) => ({ ...u, stories: filterActive24hStories(u.stories) }))
                        .filter((u: any) => u.stories.length > 0);
                    if (validFeed.length > 0) {
                        setStoryFeed(validFeed);
                    }
                }
            }
        } catch (_) {}

        fetchStories();

        const handleLocalStoryViewed = (e: any) => {
            const sid = e?.detail?.storyId;
            if (sid) markStoryViewed(String(sid));
        };
        window.addEventListener('story:viewed:local', handleLocalStoryViewed);
        return () => window.removeEventListener('story:viewed:local', handleLocalStoryViewed);
    }, []);

    const markStoryViewed = (storyId: string) => {
        setViewedStoryIds(prev => {
            if (prev.has(storyId)) return prev;
            const next = new Set(prev);
            next.add(storyId);
            try {
                localStorage.setItem('viewed_story_ids_v1', JSON.stringify(Array.from(next).slice(-200)));
            } catch (_) {}
            return next;
        });
    };

    const handleStoryFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        setShowCreateSheet(false);
        setIsTextModeCreate(false);
        if (e.target.files && e.target.files.length > 0) {
            const files = Array.from(e.target.files);
            const urls = files.map(file => URL.createObjectURL(file));
            setStoryFiles(files);
            setStoryPreviewUrls(urls);
        }
        e.target.value = '';
    };

    const currentUserId = currentUser?.id || currentUser?.userId;
    const myActiveStories = filterActive24hStories(currentUser?.stories);

    // Sort unread stories before already-viewed rings, blurred privacy profiles last
    const sortedFeed = useMemo(() => {
        return [...storyFeed].map((u) => {
            const active = filterActive24hStories(u?.stories);
            const isBlurred = isProfilePhotoBlurred(u, currentUserId);
            const isAllViewed = Boolean(currentUserId && active.length > 0 && active.every((s: any) =>
                viewedStoryIds.has(String(s.id)) || (Array.isArray(s.views) ? s.views : []).some((v: any) => String(v.userId || v.user_id) === String(currentUserId))
            ));
            return { ...u, stories: active, _isBlurred: isBlurred, _isAllViewed: isAllViewed };
        }).filter((u) => u.stories.length > 0).sort((a, b) => {
            const rank = (x: any) => x._isBlurred ? 2 : (x._isAllViewed ? 1 : 0);
            return rank(a) - rank(b);
        });
    }, [storyFeed, viewedStoryIds, currentUserId]);

    const queueableFeed = useMemo(() => {
        return sortedFeed
            .filter(u => !u._isBlurred)
            .map(u => ({ user: u, stories: u.stories }));
    }, [sortedFeed]);

    return (
        <div className="w-full space-y-3 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 p-4 sm:p-5 rounded-3xl shadow-sm">
            <div className="flex items-center justify-between px-1">
                <h3 className="text-xs sm:text-sm font-extrabold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-500 animate-pulse" />
                    <span>Active Stories &amp; Moments</span>
                </h3>
                <span className="text-[11px] font-bold text-gray-400">24h Expires</span>
            </div>

            <input ref={fileInputRef} type="file" className="hidden" accept="image/*,video/*" multiple onChange={handleStoryFileSelect} />
            <input ref={cameraInputRef} type="file" className="hidden" accept="image/*,video/*" capture="environment" onChange={handleStoryFileSelect} />

            <div className="relative">
                <div className="flex gap-4 sm:gap-5 overflow-x-auto pb-2 no-scrollbar px-1 pt-1">
                    {/* Unified Instagram-Style Your Story + Quick Add Ring */}
                    <div
                        className="flex flex-col items-center gap-1.5 flex-shrink-0 cursor-pointer group"
                        onClick={() => {
                            if (myActiveStories.length > 0) {
                                onOpenStory({
                                    stories: myActiveStories,
                                    initialIndex: 0,
                                    user: { ...currentUser, id: currentUserId, name: currentUser?.full_name || currentUser?.name || 'You' }
                                });
                            } else {
                                setShowCreateSheet(true);
                            }
                        }}
                    >
                        <div className="relative">
                            <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full p-[2.5px] transition-all duration-300 group-hover:scale-105 ${
                                myActiveStories.length > 0
                                    ? 'bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 shadow-md shadow-purple-500/20'
                                    : 'border-2 border-dashed border-indigo-400 dark:border-indigo-600'
                            }`}>
                                <div className="w-full h-full rounded-full p-[1.5px] bg-white dark:bg-gray-900 overflow-hidden">
                                    <img
                                        src={currentUser?.photos?.[0] || currentUser?.photoUrl || '/avatar-fallback.svg'}
                                        className="w-full h-full rounded-full object-cover"
                                        alt="Your Story"
                                        onError={(e) => { (e.target as any).src = '/avatar-fallback.svg'; }}
                                    />
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="Create Story"
                                title="Create Story or Moment"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowCreateSheet(true);
                                }}
                                className="absolute -bottom-0.5 -right-0.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-gradient-to-tr from-indigo-600 via-purple-600 to-rose-500 border-2 border-white dark:border-gray-900 flex items-center justify-center text-white shadow-md hover:scale-110 transition-transform cursor-pointer"
                            >
                                <Plus size={14} strokeWidth={3} />
                            </button>
                        </div>
                        <span className="text-[11px] sm:text-xs font-bold text-gray-800 dark:text-gray-200 group-hover:text-rose-500 transition-colors">
                            {myActiveStories.length > 0 ? 'Your Story' : 'Add Story'}
                        </span>
                    </div>

                    {/* Other Users' Stories Feed (Unread-first, connects seamlessly across users) */}
                    {sortedFeed.map((feedUser, idx) => {
                        const activeStories = feedUser.stories;
                        const isBlurred = feedUser._isBlurred;
                        const isAllViewed = feedUser._isAllViewed;
                        const firstUnviewedIdx = activeStories.findIndex((s: any) =>
                            !viewedStoryIds.has(String(s.id)) &&
                            !(Array.isArray(s.views) ? s.views : []).some((v: any) => String(v.userId || v.user_id) === String(currentUserId))
                        );

                        return (
                            <div
                                key={feedUser.id || idx}
                                className="flex flex-col items-center gap-1.5 flex-shrink-0 cursor-pointer group animate-in fade-in slide-in-from-right-4"
                                style={{ animationDelay: `${idx * 40}ms` }}
                                onClick={() => {
                                    if (isBlurred) {
                                        toast.info(`Connect with ${(feedUser.name || 'this member').split(' ')[0]} to unlock photos & stories`);
                                        if (typeof window !== 'undefined' && feedUser?.id) {
                                            window.dispatchEvent(new CustomEvent('openProfile', {
                                                detail: { profileId: feedUser.id, profileName: feedUser.name }
                                            }));
                                        }
                                        return;
                                    }
                                    const qIdx = queueableFeed.findIndex(q => String(q.user?.id) === String(feedUser.id));
                                    onOpenStory({
                                        user: feedUser,
                                        stories: activeStories,
                                        initialIndex: firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0,
                                        userQueue: queueableFeed,
                                        initialQueueIndex: qIdx >= 0 ? qIdx : 0
                                    });
                                }}
                            >
                                <div className="relative">
                                    <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full p-[2.5px] transition-all duration-300 ease-in-out group-hover:scale-105 ${
                                        isBlurred || isAllViewed
                                            ? 'bg-slate-300 dark:bg-slate-700 shadow-sm'
                                            : 'bg-gradient-to-tr from-amber-400 via-orange-500 to-rose-500 shadow-md shadow-orange-500/30'
                                    }`}>
                                        <div className="relative w-full h-full rounded-full p-[1.5px] bg-white dark:bg-gray-900 overflow-hidden">
                                            <img
                                                src={isBlurred ? '/avatar-fallback.svg' : (feedUser.photoUrl || '/avatar-fallback.svg')}
                                                className={`w-full h-full rounded-full object-cover ${isBlurred ? 'blur-lg scale-110' : ''}`}
                                                alt={feedUser.name || 'Member'}
                                                onError={(e) => { (e.target as any).src = '/avatar-fallback.svg'; }}
                                            />
                                            {isBlurred && (
                                                <div className="absolute inset-0 bg-slate-950/50 rounded-full flex items-center justify-center">
                                                    <Lock className="w-4 h-4 text-white" />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <span className="text-[11px] sm:text-xs font-semibold text-gray-700 dark:text-gray-300 truncate max-w-[70px]">
                                    {(feedUser.name || 'Member').split(' ')[0]}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Instagram-Style Create Moment Sheet */}
            {showCreateSheet && typeof document !== 'undefined' && createPortal(
                <div
                    className="fixed inset-0 z-[99990] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 pb-[env(safe-area-inset-bottom,0px)] animate-in fade-in duration-150"
                    onClick={() => setShowCreateSheet(false)}
                >
                    <div
                        className="w-full sm:max-w-sm bg-white dark:bg-gray-900 rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] border-t sm:border border-gray-200 dark:border-gray-800 space-y-3 shadow-2xl animate-in slide-in-from-bottom-6 duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between pb-1">
                            <h4 className="font-black text-base text-gray-900 dark:text-white">Share a Moment</h4>
                            <button type="button" onClick={() => setShowCreateSheet(false)} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5">
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="flex items-center gap-3 p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200/70 dark:border-indigo-800/60 text-left transition-colors cursor-pointer"
                            >
                                <span className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                                    <ImageIcon size={20} />
                                </span>
                                <div>
                                    <p className="font-bold text-sm text-gray-900 dark:text-white">Photo or Video Gallery</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">Pick photos/videos with filters &amp; music</p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => cameraInputRef.current?.click()}
                                className="flex items-center gap-3 p-3.5 rounded-2xl bg-pink-50 dark:bg-pink-950/40 hover:bg-pink-100 dark:hover:bg-pink-900/50 border border-pink-200/70 dark:border-pink-800/60 text-left transition-colors cursor-pointer"
                            >
                                <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-pink-500 to-rose-600 text-white flex items-center justify-center shrink-0">
                                    <Camera size={20} />
                                </span>
                                <div>
                                    <p className="font-bold text-sm text-gray-900 dark:text-white">Camera Story</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">Snap a live 24h photo or video story</p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setShowCreateSheet(false);
                                    setIsTextModeCreate(true);
                                    setStoryFiles([]);
                                    setStoryPreviewUrls([]);
                                }}
                                className="flex items-center gap-3 p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 border border-purple-200/70 dark:border-purple-800/60 text-left transition-colors cursor-pointer"
                            >
                                <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
                                    <Type size={20} />
                                </span>
                                <div>
                                    <p className="font-bold text-sm text-gray-900 dark:text-white">Create Text / Quote Story</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">Gradient card with Q&amp;A, stickers &amp; songs</p>
                                </div>
                            </button>

                            {onOpenInstantSnap && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowCreateSheet(false);
                                        onOpenInstantSnap();
                                    }}
                                    className="flex items-center gap-3 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200/70 dark:border-amber-800/60 text-left transition-colors cursor-pointer"
                                >
                                    <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0">
                                        <Zap size={20} />
                                    </span>
                                    <div>
                                        <p className="font-bold text-sm text-gray-900 dark:text-white">View-Once Instant Snap</p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">Disappears immediately after opening</p>
                                    </div>
                                </button>
                            )}
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Story Creator Modal */}
            {storyPreviewUrls && storyFiles && (
                <StoryCreator
                    storyFiles={storyFiles}
                    storyPreviewUrls={storyPreviewUrls}
                    initialTextMode={isTextModeCreate}
                    onClose={() => {
                        storyPreviewUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch {} });
                        setStoryPreviewUrls(null);
                        setStoryFiles(null);
                        setIsTextModeCreate(false);
                    }}
                    onSuccess={async () => {
                        storyPreviewUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch {} });
                        setStoryFiles(null);
                        setStoryPreviewUrls(null);
                        setIsTextModeCreate(false);
                        toast.success('🎉 Story published successfully!');
                        const me = await api.profile.getMe();
                        if (me) setCurrentUser(me);
                        fetchStories(true);
                    }}
                />
            )}
        </div>
    );
}
