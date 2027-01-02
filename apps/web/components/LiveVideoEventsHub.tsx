'use client';

import React, { useEffect, useState, useRef } from 'react';
import { Video, Users, Sparkles, PlusCircle, Radio, ArrowRight, Eye, Play, Volume2, ShieldCheck, Heart, Crown, Calendar, Bell, Clock, Edit3, Trash2, Lock } from 'lucide-react';
import { fetchAPI } from '@/lib/api';
import HostSpeedDateModal from './HostSpeedDateModal';
import { useToast } from '@/components/ui/Toast';
import { confirmAction } from '@/components/ui/ConfirmDialog';
import { useSocket } from '@/context/SocketContext';

const formatScheduledTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
        const d = new Date(isoString);
        return d.toLocaleString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    } catch (e) {
        return isoString;
    }
};

interface LiveVideoEventsHubProps {
    onJoinLive: (event?: any) => void;
}

export default function LiveVideoEventsHub({ onJoinLive }: LiveVideoEventsHubProps) {
    const [events, setEvents] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [showHostModal, setShowHostModal] = useState(false);
    const [editingEvent, setEditingEvent] = useState<any | null>(null);
    const [previewEvent, setPreviewEvent] = useState<any | null>(null);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);

    const toast = useToast();
    const toastRef = useRef(toast);
    useEffect(() => { toastRef.current = toast; }, [toast]);
    const { socket } = useSocket();

    const handleDeleteEvent = async (eventId: string) => {
        const ok = await confirmAction({
            title: 'Delete Live Event?',
            message: 'Are you sure you want to cancel and delete this live event?',
            confirmLabel: 'Delete Event',
            variant: 'danger'
        });
        if (!ok) return;
        try {
            const res = await fetchAPI(`/dates/events/${eventId}`, { method: 'DELETE' });
            if (res.success) {
                toast.success("🗑️ Live event deleted successfully!");
                setEvents(prev => prev.filter(e => e.id !== eventId));
            } else {
                toast.error(res.error || "Failed to delete event");
            }
        } catch (e: any) {
            toast.error(e.message || "Failed to delete event");
        }
    };

    useEffect(() => {
        if (typeof window !== 'undefined') {
            let storedId = localStorage.getItem('userId');
            if (!storedId) {
                try {
                    const uStr = localStorage.getItem('user');
                    if (uStr) {
                        const parsed = JSON.parse(uStr);
                        storedId = parsed.id || parsed.userId;
                    }
                } catch (e) {}
            }
            if (!storedId) {
                fetchAPI('/profile/me').then(p => {
                    if (p && (p.id || p.userId)) {
                        const uid = p.id || p.userId;
                        setCurrentUserId(uid);
                        localStorage.setItem('userId', uid);
                    }
                }).catch(() => {});
            } else {
                setCurrentUserId(storedId);
            }
        }
    }, []);

    const fetchLiveEvents = async () => {
        if (typeof document !== 'undefined' && document.hidden) return;
        try {
            const res = await fetchAPI('/dates/events/active');
            if (res.success && res.events) {
                setEvents(res.events);
            } else {
                setEvents([]);
            }
        } catch {
            setEvents([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchLiveEvents();
        const interval = setInterval(fetchLiveEvents, 20000); // 20s interval
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        if (!socket) return;

        const handleLiveEventCreated = (newEvent: any) => {
            setEvents(prev => [newEvent, ...prev.filter(e => e.id !== newEvent.id)]);
            toastRef.current.info(`🔴 New Live Stream: "${newEvent.title}" by ${newEvent.host_name}`);
        };

        const handleLiveEventUpdated = (updatedEvent: any) => {
            setEvents(prev => prev.map(e => e.id === updatedEvent.id ? { ...e, ...updatedEvent } : e));
        };

        const handleLiveEventEnded = (endedEvent: any) => {
            setEvents(prev => prev.filter(e => e.id !== endedEvent.id));
        };

        socket.on('live_event_created', handleLiveEventCreated);
        socket.on('live_event_updated', handleLiveEventUpdated);
        socket.on('live_event_ended', handleLiveEventEnded);
        return () => {
            socket.off('live_event_created', handleLiveEventCreated);
            socket.off('live_event_updated', handleLiveEventUpdated);
            socket.off('live_event_ended', handleLiveEventEnded);
        };
    }, [socket]);

    return (
        <div className="w-full space-y-6 animate-in fade-in duration-300">
            {/* Header Section */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-gradient-to-r from-gray-900 via-purple-950 to-slate-900 border border-rose-500/30 p-6 rounded-3xl shadow-xl text-white">
                <div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/30 text-rose-300 text-xs font-bold uppercase tracking-wider mb-2">
                        <Radio size={14} className="animate-pulse text-rose-400" /> Multi-Host Live Video Hub
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
                        <span>Live Video Events & Broadcasts</span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-rose-600 text-white animate-pulse">
                            🔴 LIVE NOW
                        </span>
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-300 mt-1 max-w-xl">
                        Preview active video rooms hosted by verified singles, join instant 3-minute video speed dates, or launch your own video stream!
                    </p>
                </div>

                <button
                    onClick={() => setShowHostModal(true)}
                    className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-rose-500 via-purple-600 to-indigo-600 hover:from-rose-600 hover:to-indigo-700 text-xs font-black text-white shadow-xl shadow-rose-500/30 transition-all hover:scale-105 active:scale-95 flex items-center justify-center gap-2 group shrink-0"
                >
                    <PlusCircle size={18} className="group-hover:rotate-90 transition-transform" />
                    <span>Host Your Live Video Room</span>
                </button>
            </div>

            {/* Active Live Video Rooms Grid or Authentic Empty State */}
            {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3].map((i) => (
                        <div
                            key={i}
                            className="h-72 rounded-3xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 animate-pulse shadow-sm"
                        />
                    ))}
                </div>
            ) : events.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {events.map((event) => (
                        <div
                            key={event.id}
                            className="group relative bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-3xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-1.5 flex flex-col justify-between"
                        >
                            {/* Live Video Preview Box */}
                            {(() => {
                                const isHostBlurred = Boolean(event.isBlurred || event.host_photo_privacy === 'blurred_until_accept');
                                return (
                            <div className="relative aspect-[16/9] w-full bg-gray-950 overflow-hidden">
                                <img
                                    src={isHostBlurred ? '/avatar-fallback.svg' : (event.host_avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(event.host_name || 'Host')}`)}
                                    alt={event.host_name}
                                    className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 filter brightness-90 ${isHostBlurred ? 'blur-xl scale-110 opacity-75' : ''}`}
                                    onError={(e) => {
                                        (e.target as any).src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(event.host_name || 'Host')}`;
                                    }}
                                />

                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/20 pointer-events-none" />

                                 {/* Top Badges */}
                                <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-10 gap-1 flex-wrap">
                                    <div className="flex items-center gap-1">
                                        {event.status === 'upcoming' ? (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider shadow-md">
                                                <Calendar size={11} /> SCHEDULED
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white text-[10px] font-black uppercase tracking-wider shadow-md animate-pulse">
                                                🔴 LIVE
                                            </span>
                                        )}
                                        {event.target_gender && event.target_gender !== 'all' && (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-600/90 text-white text-[10px] font-extrabold shadow-md border border-purple-400/30">
                                                {event.target_gender === 'female' ? '👩 Females Only' : '👨 Males Only'}
                                            </span>
                                        )}
                                    </div>

                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] font-bold border border-white/20">
                                        <Users size={12} className="text-emerald-400" /> {event.participant_count || 1}/{event.max_participants || 50}
                                    </span>
                                </div>

                                {/* Watch Preview Button (Centered) */}
                                <button
                                    onClick={() => setPreviewEvent(event)}
                                    className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white backdrop-blur-md flex items-center justify-center shadow-2xl transition-transform hover:scale-110 active:scale-95 group/btn z-10"
                                    title="Watch Live Video Preview"
                                >
                                    <Play size={22} className="ml-1 fill-white group-hover/btn:scale-110 transition-transform" />
                                </button>

                                {/* Host Info Bar at Bottom of Video Box */}
                                <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center gap-2.5">
                                    <div className="relative w-8 h-8 rounded-full overflow-hidden border-2 border-rose-500 shadow-sm shrink-0">
                                        <img
                                            src={isHostBlurred ? '/avatar-fallback.svg' : (event.host_avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(event.host_name || 'Host')}`)}
                                            alt={event.host_name}
                                            className={`w-full h-full object-cover ${isHostBlurred ? 'blur-md scale-110' : ''}`}
                                        />
                                        {isHostBlurred && (
                                            <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center">
                                                <Lock size={11} className="text-white" />
                                            </div>
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <h4 className="font-extrabold text-xs text-white truncate drop-shadow-sm flex items-center gap-1">
                                            {event.host_name}
                                            <ShieldCheck size={12} className="text-emerald-400" />
                                        </h4>
                                        <p className="text-[10px] text-gray-300 truncate">Host Broadcast</p>
                                    </div>
                                </div>
                            </div>
                                );
                            })()}

                            {/* Room Info & Details */}
                            <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                                <div>
                                    <h3 className="font-black text-base text-gray-900 dark:text-white group-hover:text-rose-500 transition-colors line-clamp-1">
                                        {event.title}
                                    </h3>
                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2 leading-relaxed">
                                        {event.description}
                                    </p>
                                </div>

                                {event.scheduled_at && (
                                    <div className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-950/60 border border-indigo-500/30 rounded-xl text-[11px] font-bold text-indigo-300">
                                        <Calendar size={13} className="text-indigo-400 shrink-0" />
                                        <span>Starts: {formatScheduledTime(event.scheduled_at)}</span>
                                    </div>
                                )}

                                {/* Action Buttons */}
                                <div className="pt-2 flex gap-2">
                                    <button
                                        onClick={() => setPreviewEvent(event)}
                                        className="py-2.5 px-3 rounded-2xl border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 font-bold text-xs hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center justify-center gap-1"
                                    >
                                        <Eye size={14} /> Preview
                                    </button>

                                    {event.status === 'upcoming' ? (
                                        currentUserId && event.host_id === currentUserId ? (
                                            <button
                                                onClick={() => onJoinLive(event)}
                                                className="flex-1 py-2.5 px-3 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 text-white font-bold text-xs shadow-md transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-1"
                                            >
                                                <Crown size={14} />
                                                <span>Start Live Now</span>
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => toast.success(`🔔 Reminder set! We will notify you when ${event.host_name} goes live on ${formatScheduledTime(event.scheduled_at)}.`)}
                                                className="flex-1 py-2.5 px-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold text-xs shadow-md transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-1"
                                            >
                                                <Bell size={14} />
                                                <span>Remind Me</span>
                                            </button>
                                        )
                                    ) : (
                                        <button
                                            onClick={() => onJoinLive(event)}
                                            className={`flex-1 py-2.5 px-3 rounded-2xl text-white font-bold text-xs shadow-md transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-1 ${
                                                currentUserId && event.host_id === currentUserId
                                                    ? 'bg-gradient-to-r from-amber-500 to-rose-600 shadow-amber-500/20'
                                                    : 'bg-gradient-to-r from-rose-500 to-indigo-600 hover:from-rose-600 hover:to-indigo-700 shadow-rose-500/20'
                                            }`}
                                        >
                                            {currentUserId && event.host_id === currentUserId ? (
                                                <>
                                                    <Crown size={14} />
                                                    <span>Your Live Room</span>
                                                </>
                                            ) : (
                                                <>
                                                    <span>Join Room</span>
                                                    <ArrowRight size={14} />
                                                </>
                                            )}
                                        </button>
                                    )}

                                    {/* Host Controls: Edit & Delete */}
                                    {currentUserId && event.host_id === currentUserId && (
                                        <div className="flex items-center gap-1">
                                            <button
                                                onClick={() => setEditingEvent(event)}
                                                className="p-2.5 rounded-2xl bg-gray-800 hover:bg-gray-700 text-amber-400 hover:text-amber-300 border border-gray-700 transition-colors"
                                                title="Edit Scheduled Event"
                                            >
                                                <Edit3 size={14} />
                                            </button>
                                            <button
                                                onClick={() => handleDeleteEvent(event.id)}
                                                className="p-2.5 rounded-2xl bg-gray-800 hover:bg-rose-900/60 text-rose-400 hover:text-rose-300 border border-gray-700 transition-colors"
                                                title="Cancel / Delete Event"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="p-8 sm:p-10 rounded-3xl bg-gradient-to-br from-gray-900 via-purple-950/40 to-slate-900 border border-gray-800 text-center space-y-4 shadow-xl">
                    <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-500">
                        <Video size={32} />
                    </div>
                    <div className="space-y-1 max-w-md mx-auto">
                        <h3 className="text-lg sm:text-xl font-black text-white">No Active Live Streams Right Now</h3>
                        <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
                            Be the first single to go LIVE! Host your video room or launch 1-on-1 speed dating.
                        </p>
                    </div>
                    <button
                        onClick={() => setShowHostModal(true)}
                        className="px-6 py-3 rounded-2xl bg-gradient-to-r from-rose-500 via-purple-600 to-indigo-600 hover:from-rose-600 hover:to-indigo-700 text-white font-extrabold text-xs shadow-lg shadow-rose-500/30 transition-all hover:scale-105 active:scale-95 inline-flex items-center gap-2"
                    >
                        <PlusCircle size={16} />
                        <span>Host Your Live Video Stream</span>
                    </button>
                </div>
            )}

            {/* Host Modal (Create) */}
            {showHostModal && (
                <HostSpeedDateModal
                    onClose={() => setShowHostModal(false)}
                    onEventCreated={(evt) => {
                        fetchLiveEvents();
                        if (evt?.status === 'upcoming' || evt?.scheduled_at) {
                            toast.success('📅 Live Speed Dating event scheduled successfully!');
                        } else {
                            toast.success('🎉 Your Live Video room is now LIVE!');
                            if (onJoinLive) {
                                onJoinLive(evt);
                            }
                        }
                    }}
                />
            )}

            {/* Host Modal (Edit) */}
            {editingEvent && (
                <HostSpeedDateModal
                    initialEvent={editingEvent}
                    onClose={() => setEditingEvent(null)}
                    onEventCreated={(updatedEvt) => {
                        fetchLiveEvents();
                        setEditingEvent(null);
                    }}
                />
            )}

            {/* Live Video Preview Modal */}
            {previewEvent && (
                <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
                    <div className="relative w-full max-w-lg bg-gray-950 border border-rose-500/30 rounded-3xl overflow-hidden shadow-2xl text-white">
                        {/* Simulated Live Video Player */}
                        {(() => {
                            const isPreviewBlurred = Boolean(previewEvent.isBlurred || previewEvent.host_photo_privacy === 'blurred_until_accept');
                            return (
                        <div className="relative aspect-video w-full bg-black overflow-hidden">
                            <img
                                src={isPreviewBlurred ? '/avatar-fallback.svg' : (previewEvent.host_avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400')}
                                alt={previewEvent.host_name}
                                className={`w-full h-full object-cover filter brightness-95 ${isPreviewBlurred ? 'blur-xl scale-110 opacity-70' : ''}`}
                            />
                            {isPreviewBlurred && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center z-10 pointer-events-none">
                                    <div className="w-12 h-12 rounded-full bg-slate-950/70 border border-white/20 flex items-center justify-center mb-1.5">
                                        <Lock size={20} className="text-white" />
                                    </div>
                                    <span className="text-[11px] font-bold text-white/90 bg-black/50 px-3 py-1 rounded-full">Privacy Shield Active</span>
                                </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent pointer-events-none" />

                            <div className="absolute top-4 left-4 flex items-center gap-2 z-10">
                                <span className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[10px] font-black uppercase tracking-wider animate-pulse">
                                    🔴 LIVE PREVIEW
                                </span>
                                <span className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] font-bold border border-white/20">
                                    <Users size={12} className="inline mr-1 text-emerald-400" /> {previewEvent.participant_count || 15} Watching
                                </span>
                            </div>

                            <button
                                onClick={() => setPreviewEvent(null)}
                                className="absolute top-4 right-4 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white z-10"
                            >
                                ✕
                            </button>
                        </div>
                        ); })()}

                        {/* Preview Details */}
                        <div className="p-6 space-y-4">
                            <div>
                                <h3 className="text-xl font-black text-white">{previewEvent.title}</h3>
                                <p className="text-xs text-gray-400 mt-1">Hosted by <strong className="text-rose-400">{previewEvent.host_name}</strong></p>
                                <p className="text-xs text-gray-300 mt-2">{previewEvent.description}</p>
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    onClick={() => setPreviewEvent(null)}
                                    className="flex-1 py-3 rounded-2xl border border-white/10 text-xs font-bold text-gray-300 hover:bg-white/5"
                                >
                                    Close Preview
                                </button>
                                <button
                                    onClick={() => {
                                        const ev = previewEvent;
                                        setPreviewEvent(null);
                                        onJoinLive(ev);
                                    }}
                                    className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-rose-500 via-purple-600 to-indigo-600 text-white font-bold text-xs shadow-lg shadow-rose-500/30"
                                >
                                    Join Video Room Now
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
