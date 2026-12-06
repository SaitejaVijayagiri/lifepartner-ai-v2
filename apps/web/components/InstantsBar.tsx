'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Camera, Zap, Plus, Check, Eye, Lock } from 'lucide-react';
import { api } from '@/lib/api';
import InstantCameraModal from './InstantCameraModal';
import InstantViewerModal from './InstantViewerModal';
import { useToast } from '@/components/ui/Toast';
import { useSocket } from '@/context/SocketContext';

interface InstantItem {
    id: string;
    senderId: string;
    senderName: string;
    senderAvatar?: string;
    caption?: string;
    createdAt: string;
    hasViewed: boolean;
    isOwn: boolean;
    mediaUrl?: string | null;
    isBlurred?: boolean;
    photo_privacy?: string;
}

interface InstantsBarProps {
    onSelectMatchForSnap?: (matchId: string) => void;
}

export default function InstantsBar({ onSelectMatchForSnap }: InstantsBarProps) {
    const toast = useToast();
    const { socket } = useSocket() as any;
    const [instants, setInstants] = useState<InstantItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [showCamera, setShowCamera] = useState(false);
    const [viewingInstantId, setViewingInstantId] = useState<string | null>(null);

    const [snapBackRecipient, setSnapBackRecipient] = useState<{ id: string; name: string } | null>(null);

    const fetchInstants = useCallback(async () => {
        try {
            const res = await api.get('/instants/feed');
            if (res?.success && Array.isArray(res.instants)) {
                setInstants(res.instants);
            }
        } catch (err) {
            console.warn('[InstantsBar] Failed to load instants feed:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchInstants();
        const handleCreated = () => fetchInstants();
        window.addEventListener('instant:created', handleCreated);
        return () => window.removeEventListener('instant:created', handleCreated);
    }, [fetchInstants]);

    useEffect(() => {
        if (!socket) return;
        const handleNewInstant = () => fetchInstants();
        socket.on('instant:new', handleNewInstant);
        return () => socket.off('instant:new', handleNewInstant);
    }, [socket, fetchInstants]);

    const handleInstantViewed = (viewedId: string) => {
        setInstants(prev =>
            prev.map(item => (item.id === viewedId ? { ...item, hasViewed: true, mediaUrl: null } : item))
        );
    };

    // Group active snaps by sender so each user appears exactly ONCE in the bar
    const displayInstants = React.useMemo(() => {
        const userMap = new Map<string, { latest: InstantItem; count: number; hasUnviewed: boolean }>();
        for (const item of instants) {
            const key = item.senderId;
            const existing = userMap.get(key);
            if (!existing) {
                userMap.set(key, {
                    latest: item,
                    count: 1,
                    hasUnviewed: !item.hasViewed
                });
            } else {
                existing.count += 1;
                if (!item.hasViewed) {
                    existing.hasUnviewed = true;
                    // Prioritize showing unviewed snap
                    if (existing.latest.hasViewed) {
                        existing.latest = item;
                    }
                }
            }
        }
        return Array.from(userMap.values()).map(g => ({
            ...g.latest,
            hasViewed: !g.hasUnviewed,
            snapCount: g.count
        }));
    }, [instants]);

    if (!loading && displayInstants.length === 0) {
        return null;
    }

    return (
        <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-3 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2 px-1">
                <div className="flex items-center space-x-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-500/20 text-amber-500 dark:text-amber-400">
                        <Zap className="w-3.5 h-3.5 fill-amber-500 dark:fill-amber-400" />
                    </span>
                    <h3 className="font-bold text-xs tracking-wide uppercase text-slate-800 dark:text-slate-200">
                        Instants • View Once
                    </h3>
                </div>
                <span className="text-[10px] text-slate-400 font-medium">Disappears when opened</span>
            </div>

            <div className="flex items-center space-x-3 overflow-x-auto no-scrollbar py-1 px-1">
                {/* Take Snap Button */}
                <div className="flex flex-col items-center space-y-1 flex-shrink-0">
                    <button
                        type="button"
                        onClick={() => setShowCamera(true)}
                        className="relative group w-14 h-14 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-pink-500 p-[2px] shadow-md hover:scale-105 transition-transform cursor-pointer"
                    >
                        <div className="w-full h-full bg-slate-900 rounded-full flex items-center justify-center text-white">
                            <Camera className="w-6 h-6 text-amber-400 group-hover:scale-110 transition-transform" />
                            <span className="absolute bottom-0 right-0 w-4 h-4 bg-amber-500 rounded-full border-2 border-slate-900 flex items-center justify-center">
                                <Plus className="w-3 h-3 text-black font-bold" />
                            </span>
                        </div>
                    </button>
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Take Snap</span>
                </div>

                {/* Instant Items */}
                {displayInstants.map(instant => {
                    const isViewed = instant.hasViewed;
                    const isShielded = Boolean(instant.isBlurred || instant.photo_privacy === 'blurred_until_accept');
                    const isMuted = isShielded || (isViewed && !instant.isOwn);

                    return (
                        <div
                            key={instant.id}
                            className="flex flex-col items-center space-y-1 flex-shrink-0 cursor-pointer group"
                            onClick={() => {
                                if (isShielded) {
                                    toast.info('Privacy Shield is active — connect to view this snap.');
                                    return;
                                }
                                if (isViewed && !instant.isOwn) {
                                    toast.info('Snap already viewed — view-once snaps disappear after opening.');
                                    return;
                                }
                                setViewingInstantId(instant.id);
                            }}
                        >
                            <div
                                className={`relative w-14 h-14 rounded-full p-[2px] transition-transform ${
                                    isMuted
                                        ? 'bg-slate-300 dark:bg-slate-700 opacity-75'
                                        : instant.isOwn
                                            ? 'bg-gradient-to-tr from-indigo-500 via-amber-500 to-rose-500 shadow-md group-hover:scale-105'
                                            : 'bg-gradient-to-tr from-amber-400 via-pink-500 to-rose-500 animate-pulse shadow-md group-hover:scale-105'
                                }`}
                            >
                                <div className="relative w-full h-full rounded-full overflow-hidden border-2 border-white dark:border-slate-900 bg-slate-100">
                                    <img
                                        src={isShielded ? '/avatar-fallback.svg' : (instant.senderAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(instant.senderName || 'Member')}`)}
                                        alt={instant.senderName || 'Member'}
                                        className={`w-full h-full object-cover ${isShielded ? 'blur-lg scale-110' : ''}`}
                                    />
                                    {isShielded && (
                                        <div className="absolute inset-0 bg-slate-950/45 flex items-center justify-center">
                                            <Lock className="w-4 h-4 text-white" />
                                        </div>
                                    )}
                                </div>

                                {/* Icon Overlay Badge */}
                                <div
                                    className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center text-[9px] font-bold ${
                                        instant.isOwn
                                            ? 'bg-indigo-600 text-white shadow-sm'
                                            : isMuted
                                                ? 'bg-slate-400 text-white'
                                                : 'bg-amber-500 text-slate-950 shadow-sm'
                                    }`}
                                >
                                    {instant.isOwn ? <Eye className="w-2.5 h-2.5" /> : isMuted ? <Lock className="w-2.5 h-2.5" /> : <Zap className="w-2.5 h-2.5 fill-slate-950" />}
                                </div>
                            </div>

                            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 max-w-[60px] truncate text-center">
                                {instant.isOwn ? 'Your Snap' : (instant.senderName || 'Member').split(' ')[0]}
                            </span>
                        </div>
                    );
                })}

                {/* Empty State message if no active feed snaps */}
                {!loading && instants.length === 0 && (
                    <div className="flex items-center space-x-2 text-xs text-slate-400 pl-2">
                        <span>No new snaps. Tap <strong>Take Snap</strong> to send one! ⚡</span>
                    </div>
                )}
            </div>

            {/* Camera Modal */}
            {showCamera && (
                <InstantCameraModal
                    recipientId={snapBackRecipient?.id}
                    recipientName={snapBackRecipient?.name}
                    onClose={() => {
                        setShowCamera(false);
                        setSnapBackRecipient(null);
                    }}
                    onSuccess={() => {
                        fetchInstants();
                        setSnapBackRecipient(null);
                    }}
                />
            )}

            {/* Viewer Modal */}
            {viewingInstantId && (() => {
                const selectedInstant = instants.find(i => i.id === viewingInstantId);
                return (
                    <InstantViewerModal
                        instantId={viewingInstantId}
                        initialMediaUrl={selectedInstant?.mediaUrl}
                        isOwn={selectedInstant?.isOwn}
                        onClose={() => setViewingInstantId(null)}
                        onViewed={handleInstantViewed}
                        onDeleted={(deletedId) => {
                            setInstants(prev => prev.filter(i => i.id !== deletedId));
                        }}
                        onSnapBack={(senderId, senderName) => {
                            setSnapBackRecipient({ id: senderId, name: senderName });
                            setShowCamera(true);
                        }}
                    />
                );
            })()}
        </div>
    );
}
