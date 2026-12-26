'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Music, Play, Square, Tv, Video, X } from 'lucide-react';
import { api } from '@/lib/api';
import { isMediaUnlocked } from '@/lib/adRewards';
import { useToast } from '@/components/ui/Toast';
import RewardedAdModal from '../RewardedAdModal';
import { getYoutubeId } from './chatUtils';

export interface ChatSharedMediaCardProps {
    title: string;
    artist: string;
    coverUrl: string;
    audioUrl: string;
    videoUrl?: string;
    socket?: any;
    partnerId?: string;
    onStartSync?: (track: any) => void;
    currentUser?: any;
    partnerName?: string;
    onFullscreen?: (videoId: string) => void;
}

export const ChatSharedMediaCard = ({
    title,
    artist,
    coverUrl,
    audioUrl,
    videoUrl,
    socket,
    partnerId,
    onStartSync,
    currentUser,
    partnerName = 'your match',
    onFullscreen
}: ChatSharedMediaCardProps) => {
    const toast = useToast();
    const [showVideo, setShowVideo] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [playbackError, setPlaybackError] = useState(false);
    const [showRewardModal, setShowRewardModal] = useState(false);
    const [dynamicYtId, setDynamicYtId] = useState<string | null>(null);
    const [isResolvingVideo, setIsResolvingVideo] = useState(false);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    useEffect(() => {
        return () => {
            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current.src = '';
                audioRef.current = null;
            }
        };
    }, []);

    const isUserVip = Boolean(currentUser?.is_premium || currentUser?.isPremium);
    const isUnlocked = isUserVip || isMediaUnlocked(currentUser);

    const rawYtId = (videoUrl ? getYoutubeId(videoUrl) : null) || (audioUrl ? getYoutubeId(audioUrl) : null);
    const resolvedYtId = dynamicYtId || rawYtId;
    const isCorrupted = (audioUrl && audioUrl.includes('[Hidden Contact')) || (videoUrl && videoUrl.includes('[Hidden Contact'));
    const isDirectVideo = (videoUrl && (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) && (videoUrl.includes('.mp4') || videoUrl.includes('.m4v') || videoUrl.includes('.webm') || videoUrl.includes('.ogg'))) ||
                          (audioUrl && (audioUrl.startsWith('http://') || audioUrl.startsWith('https://')) && (audioUrl.includes('.mp4') || audioUrl.includes('.m4v') || audioUrl.includes('.webm') || audioUrl.includes('.ogg')));
    const effectiveVideoUrl = videoUrl || (isDirectVideo ? audioUrl : '');

    const toggleAudio = (e: React.MouseEvent) => {
        e.stopPropagation();

        if (resolvedYtId) {
            if (!isUnlocked) {
                setShowRewardModal(true);
                return;
            }
            setShowVideo(prev => !prev);
            return;
        }

        const targetUrl = audioUrl || videoUrl || '';
        if (!targetUrl || isCorrupted) {
            console.warn('[ChatSharedMediaCard] No valid audio stream available to play');
            setPlaybackError(true);
            return;
        }

        if (isPlaying) {
            if (audioRef.current) {
                audioRef.current.pause();
            }
            setIsPlaying(false);
            return;
        }

        setPlaybackError(false);

        if (!audioRef.current) {
            const audio = new Audio(targetUrl);
            audioRef.current = audio;
            audio.volume = 0.8;
            audio.onended = () => setIsPlaying(false);
            audio.onerror = (err) => {
                console.warn('[ChatSharedMediaCard] Audio playback error:', err);
                setIsPlaying(false);
                setPlaybackError(true);
                audioRef.current = null;
            };
        }

        audioRef.current.play().then(() => {
            setIsPlaying(true);
        }).catch((err) => {
            console.warn('[ChatSharedMediaCard] Play failed:', err);
            setIsPlaying(false);
            setPlaybackError(true);
            audioRef.current = null;
        });
    };

    const handleWatchVideo = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (audioRef.current) {
            audioRef.current.pause();
        }
        setIsPlaying(false);

        if (!isUnlocked) {
            setShowRewardModal(true);
            return;
        }

        setShowVideo(true);

        if (!resolvedYtId && !isDirectVideo) {
            setIsResolvingVideo(true);
            try {
                const res = await api.interactions.searchYoutubeVideo(`${artist} ${title} official video`);
                const videoId = res?.videoId || res?.data?.videoId || res?.data?.data?.videoId;
                if (videoId) {
                    setDynamicYtId(videoId);
                }
            } catch (err) {
                console.warn('[ChatSharedMediaCard] Failed to resolve YouTube video:', err);
            } finally {
                setIsResolvingVideo(false);
            }
        }
    };

    const handleAdUnlocked = async () => {
        setShowVideo(true);
        if (!resolvedYtId && !isDirectVideo) {
            setIsResolvingVideo(true);
            try {
                const res = await api.interactions.searchYoutubeVideo(`${artist} ${title} official video`);
                const videoId = res?.videoId || res?.data?.videoId || res?.data?.data?.videoId;
                if (videoId) {
                    setDynamicYtId(videoId);
                }
            } catch (err) {
                console.warn('[ChatSharedMediaCard] Failed to resolve YouTube video:', err);
            } finally {
                setIsResolvingVideo(false);
            }
        }
    };

    return (
        <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col space-y-2.5 p-3 rounded-2xl bg-gradient-to-br from-slate-900 via-pink-950/40 to-slate-900 border border-pink-500/40 shadow-xl w-full max-w-[290px] sm:max-w-[320px] my-0.5 text-white select-none box-border"
        >
            <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
                <img src={coverUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400'} className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover shadow-md flex-shrink-0 bg-slate-800" alt={title} />
                <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-xs sm:text-sm text-white truncate">{title}</h4>
                    <p className="text-[10px] sm:text-[11px] text-pink-300 truncate">{artist}</p>
                    <span className="inline-block mt-0.5 text-[9px] px-2 py-0.5 rounded-md bg-pink-500/20 text-pink-300 font-medium">
                        🎧 Shared Music & Video
                    </span>
                </div>
            </div>

            {showVideo ? (
                <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800 mt-1 flex items-center justify-center flex-col">
                    {isResolvingVideo ? (
                        <div className="p-3 text-center flex flex-col items-center justify-center space-y-2 h-full w-full bg-slate-900">
                            <Loader2 size={24} className="text-pink-400 animate-spin" />
                            <p className="text-[11px] text-slate-300 font-medium">Finding Full Official HD Video...</p>
                        </div>
                    ) : isDirectVideo ? (
                        <video src={effectiveVideoUrl} controls autoPlay playsInline className="w-full h-full object-contain bg-black" />
                    ) : resolvedYtId ? (
                        <iframe
                            src={`https://www.youtube.com/embed/${resolvedYtId}?autoplay=1&enablejsapi=1&fs=1&origin=${encodeURIComponent(typeof window !== 'undefined' && window.location.origin.startsWith('http') && !window.location.origin.includes('localhost') ? window.location.origin : 'https://www.lifepartnerai.in')}&playsinline=1&rel=0`}
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; webkitfullscreen; fullscreen"
                            referrerPolicy="strict-origin-when-cross-origin"
                            allowFullScreen
                            title={title}
                        />
                    ) : (
                        <div className="p-3 text-center flex flex-col items-center justify-center space-y-1.5 h-full w-full bg-slate-900">
                            <Tv size={22} className="text-pink-400 animate-pulse" />
                            <p className="text-[11px] text-slate-200 font-medium leading-tight truncate max-w-full px-1">{title}</p>
                            <a
                                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${artist} ${title} official video`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="py-1 px-3 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-bold shadow-md transition-transform active:scale-95 flex items-center space-x-1"
                            >
                                <span>▶ Watch on YouTube</span>
                            </a>
                            <button
                                onClick={() => setShowVideo(false)}
                                className="text-[9px] text-slate-400 underline mt-0.5 hover:text-white cursor-pointer"
                            >
                                Back to Controls
                            </button>
                        </div>
                    )}
                    {(isDirectVideo || resolvedYtId) && (
                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                            {resolvedYtId && (
                                <a
                                    href={`https://www.youtube.com/watch?v=${resolvedYtId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2 py-0.5 bg-red-600 hover:bg-red-700 text-white rounded-md text-[10px] font-bold shadow flex items-center gap-1"
                                    title="Open in YouTube (If embedding is restricted)"
                                >
                                    <span>YouTube</span>
                                    <Tv size={10} />
                                </a>
                            )}
                            <button
                                onClick={() => setShowVideo(false)}
                                className="p-1 bg-black/70 hover:bg-black/90 text-white rounded-full text-[10px] cursor-pointer"
                                title="Close Video"
                            >
                                <X size={12} />
                            </button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="flex flex-col space-y-1.5 pt-1">
                    {isPlaying && (
                        <div className="flex items-center justify-center gap-1 bg-pink-950/60 p-1 rounded-lg border border-pink-500/30">
                            <span className="w-1 bg-pink-400 rounded-full animate-bounce h-3"></span>
                            <span className="w-1 bg-pink-400 rounded-full animate-bounce [animation-delay:0.15s] h-4"></span>
                            <span className="w-1 bg-pink-400 rounded-full animate-bounce [animation-delay:0.3s] h-2"></span>
                            <span className="w-1 bg-pink-400 rounded-full animate-bounce [animation-delay:0.45s] h-4"></span>
                            <span className="text-[10px] font-bold text-pink-300 ml-1">Playing Track...</span>
                        </div>
                    )}
                    <div className="grid grid-cols-3 gap-1.5 w-full pt-0.5">
                        <button
                            onClick={toggleAudio}
                            className={`py-1.5 px-1 rounded-xl ${isPlaying ? 'bg-amber-600 hover:bg-amber-700' : 'bg-pink-500 hover:bg-pink-600'} text-white font-bold text-[11px] flex items-center justify-center space-x-1 shadow-md active:scale-95 transition-transform truncate cursor-pointer`}
                            title={isPlaying ? 'Pause' : 'Play'}
                        >
                            {isPlaying ? <Square size={11} fill="white" className="shrink-0" /> : <Play size={11} fill="white" className="shrink-0" />}
                            <span className="truncate">{isPlaying ? 'Pause' : 'Play'}</span>
                        </button>

                        <button
                            onClick={(e) => {
                                toggleAudio(e);
                                if (socket && partnerId) {
                                    socket.emit("music_play_sync", { to: partnerId, title, artist, coverUrl, audioUrl, videoUrl });
                                    toast.success("🎧 Synced music playback with match!");
                                }
                                if (onStartSync) {
                                    onStartSync({ title, artist, coverUrl, audioUrl, videoUrl, isPlaying: true });
                                }
                            }}
                            className="py-1.5 px-1 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-[10px] flex items-center justify-center space-x-1 shadow-md active:scale-95 transition-transform truncate cursor-pointer"
                            title="Listen Together in Real-Time"
                        >
                            <Music size={11} className="shrink-0" />
                            <span className="truncate">Sync</span>
                        </button>

                        <button
                            onClick={handleWatchVideo}
                            className="py-1.5 px-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-pink-300 font-bold text-[10px] flex items-center justify-center space-x-1 border border-pink-500/30 active:scale-95 transition-transform truncate cursor-pointer"
                            title="Watch Video"
                        >
                            <Video size={11} className="shrink-0" />
                            <span className="truncate">Video</span>
                        </button>
                    </div>
                </div>
            )}
            {playbackError && (
                <div className="flex flex-col items-center space-y-1.5 mt-1 pt-1.5 border-t border-rose-500/20">
                    <p className="text-[10px] text-rose-400 text-center font-medium">Audio preview unavailable for this track.</p>
                    <a
                        href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${artist} ${title} official audio`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 rounded-lg text-[10px] font-semibold border border-rose-500/30 transition-colors shadow-sm"
                    >
                        <span>Listen / Watch on YouTube</span>
                        <Tv size={11} />
                    </a>
                </div>
            )}

            {/* Rewarded Video Modal for In-Chat Shared Card */}
            <RewardedAdModal
                isOpen={showRewardModal}
                onClose={() => setShowRewardModal(false)}
                onUnlocked={handleAdUnlocked}
                partnerName={partnerName}
                songTitle={title}
            />
        </div>
    );
};

export default ChatSharedMediaCard;
