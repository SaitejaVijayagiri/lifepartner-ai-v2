'use client';

import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { api } from '@/lib/api';
import GameModal from './GameModal';
import { useSocket } from '@/context/SocketContext';
import { useAuth } from '@/context/AuthContext';
import { useCall } from '@/context/CallContext';
import { Sparkles, Video, Phone, Gift, Send, X, Check, CheckCheck, SmilePlus, Trash2, Camera, Mic, Square, Image as ImageIcon, Reply, CalendarClock, MoreVertical, Maximize2, RotateCw, Sliders, Download, Zap, Music, Play, Pause, Tv, Gamepad2, HelpCircle, EyeOff, Paperclip, PlusCircle, ChevronDown, ChevronUp, Bell, BellOff, Ban, ShieldAlert, Flag, Loader2, Headphones, Clock, Copy, AlertCircle, Search } from 'lucide-react';
import Cropper from 'react-easy-crop';
import GiftModal from './GiftModal';
import ProfileModal from './ProfileModal';
import StickerPicker from './StickerPicker';
import InstantCameraModal from './InstantCameraModal';
import InstantViewerModal from './InstantViewerModal';
import ChatMusicJukebox from './ChatMusicJukebox';
import RewardedAdModal from './RewardedAdModal';
import { isMediaUnlocked } from '@/lib/adRewards';
import { useToast } from '@/components/ui/Toast';
import { filterActive24hStories, formatChatMessagePreview } from '@/lib/utils';
import { useVisualViewport } from '@/lib/useVisualViewport';

interface ChatWindowProps {
    connectionId: string;
    partner: {
        id: string;
        name: string;
        photoUrl: string;
        role?: string;
    };
    initialMessage?: string;
    onClose?: () => void;
    onVideoCall?: () => void;
    onAudioCall?: () => void;
    className?: string;
    isCallMode?: boolean;
    onMessagesRead?: () => void;
    onMessageSent?: (msg?: any) => void;
}

const FILTER_PRESETS = [
    { name: 'Normal', value: 'none' },
    { name: 'Golden Hour 🌅', value: 'sepia(0.3) brightness(1.1) contrast(1.1) saturate(1.4) hue-rotate(-5deg)' },
    { name: 'Soft Glam 🌸', value: 'brightness(1.15) contrast(0.9) saturate(1.1) sepia(0.1) hue-rotate(-15deg)' },
    { name: 'Paris ✨', value: 'sepia(0.2) contrast(1.1) brightness(1.1) hue-rotate(-10deg) saturate(1.2)' },
    { name: 'Baddie 💅', value: 'contrast(1.3) brightness(0.95) saturate(1.1) hue-rotate(10deg)' },
    { name: 'Cinematic 🎬', value: 'brightness(0.9) contrast(1.2) saturate(1.3) sepia(0.2) hue-rotate(15deg)' },
    { name: 'Retro 90s 📼', value: 'contrast(1.3) saturate(0.8) sepia(0.4) brightness(0.9)' },
    { name: 'Noir 🖤', value: 'grayscale(1) contrast(1.2)' },
    { name: 'Dreamy ☁️', value: 'blur(0.5px) brightness(1.1) contrast(0.9) saturate(1.2)' },
    { name: 'Cyberpunk 🌆', value: 'contrast(1.4) saturate(1.5) hue-rotate(30deg) brightness(0.9)' },
    { name: 'Vintage 🎞️', value: 'sepia(0.5) contrast(1.1) brightness(0.9) saturate(1.2)' },
    { name: 'Emerald Forest 🌿', value: 'contrast(1.2) saturate(1.3) hue-rotate(-15deg) brightness(0.95) sepia(0.1)' },
    { name: 'Ocean Breeze 🌊', value: 'contrast(1.1) saturate(1.4) hue-rotate(180deg) brightness(1.05)' },
    { name: 'Midnight Glow 🌌', value: 'brightness(0.8) contrast(1.3) saturate(1.5) hue-rotate(-45deg)' },
    { name: 'Fairy Dust ✨', value: 'brightness(1.2) saturate(1.2) contrast(0.95) sepia(0.15) hue-rotate(15deg) blur(0.3px)' },
    { name: 'Warm Sunset 🌅', value: 'sepia(0.4) saturate(1.6) brightness(1.05) contrast(1.1) hue-rotate(-10deg)' },
    { name: 'Cool Mint 🍃', value: 'contrast(1.05) saturate(1.25) hue-rotate(120deg) brightness(1.02)' },
    { name: 'Gothic Punk 🧛', value: 'grayscale(0.6) contrast(1.5) brightness(0.85) sepia(0.1)' },
    { name: 'Barbie Core 🎀', value: 'hue-rotate(320deg) saturate(1.6) brightness(1.1) contrast(1.05)' },
    { name: 'Teal & Orange 🍊', value: 'contrast(1.2) saturate(1.3) sepia(0.1) hue-rotate(-5deg) brightness(0.98)' },
    { name: 'Noir Dark 🩸', value: 'contrast(1.6) grayscale(1) brightness(0.9)' }
];

function parseStoryReplyText(text: string) {
    if (!text || typeof text !== 'string' || !text.startsWith('[STORY_REPLY:')) return null;
    const endIdx = text.indexOf(']');
    if (endIdx === -1) return null;

    const inner = text.substring(13, endIdx);
    const replyText = text.substring(endIdx + 1);
    const parts = inner.split(':');

    if (parts.length < 2) return null;

    let storyUrl = '';
    let storyType = 'image';
    let textsMetadata = '';
    let cId = '';
    let cNameEncoded = '';
    let cPhotoEncoded = '';

    if (parts[0] === 'http' || parts[0] === 'https') {
        storyUrl = `${parts[0]}:${parts[1]}`;
        storyType = parts[2] === 'video' ? 'video' : 'image';
        textsMetadata = parts[3] || '';
        cId = parts[4] || '';
        cNameEncoded = parts[5] || '';
        cPhotoEncoded = parts[6] || '';
    } else {
        try {
            storyUrl = decodeURIComponent(parts[0] || '');
        } catch (e) {
            storyUrl = parts[0] || '';
        }
        storyType = parts[1] === 'video' ? 'video' : 'image';
        textsMetadata = parts[2] || '';
        cId = parts[3] || '';
        cNameEncoded = parts[4] || '';
        cPhotoEncoded = parts[5] || '';
    }

    return {
        storyUrl,
        storyType,
        textsMetadata,
        cId,
        cNameEncoded,
        cPhotoEncoded,
        replyText
    };
}

const ChatSharedMediaCard = ({ 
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
}: { 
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
}) => {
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

const VoiceNoteWaveformPlayer = ({ audioUrl, isMe }: { audioUrl: string; isMe: boolean }) => {
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [playbackRate, setPlaybackRate] = useState<number>(1);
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

    const togglePlay = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!audioRef.current) {
            const audio = new Audio(audioUrl);
            audio.playbackRate = playbackRate;
            audioRef.current = audio;

            audio.ontimeupdate = () => setCurrentTime(audio.currentTime);
            audio.onloadedmetadata = () => setDuration(audio.duration);
            audio.onended = () => {
                setIsPlaying(false);
                setCurrentTime(0);
            };
        }

        if (isPlaying) {
            audioRef.current.pause();
            setIsPlaying(false);
        } else {
            audioRef.current.playbackRate = playbackRate;
            audioRef.current.play().then(() => setIsPlaying(true)).catch(console.error);
        }
    };

    const toggleSpeed = (e: React.MouseEvent) => {
        e.stopPropagation();
        const speeds = [1, 1.5, 2];
        const nextIdx = (speeds.indexOf(playbackRate) + 1) % speeds.length;
        const nextSpeed = speeds[nextIdx];
        setPlaybackRate(nextSpeed);
        if (audioRef.current) {
            audioRef.current.playbackRate = nextSpeed;
        }
    };

    const formatTime = (secs: number) => {
        if (!secs || isNaN(secs)) return '0:00';
        const m = Math.floor(secs / 60);
        const s = Math.floor(secs % 60);
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    };

    const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

    return (
        <div 
            onClick={(e) => e.stopPropagation()} 
            className={`flex items-center gap-2 sm:gap-3 p-2.5 sm:p-3 rounded-2xl min-w-[170px] w-full max-w-[260px] sm:min-w-[240px] select-none my-1 ${isMe ? 'bg-indigo-700/60 border border-white/20' : 'bg-slate-800/80 border border-white/10'}`}
        >
            <button
                type="button"
                onClick={togglePlay}
                className="w-10 h-10 rounded-full bg-white text-indigo-600 dark:text-indigo-900 flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-all shrink-0 cursor-pointer"
            >
                {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
            </button>

            <div className="flex-1 flex flex-col justify-center gap-1">
                {/* Waveform Equalizer Bars */}
                <div className="flex items-center gap-1 h-6 px-1">
                    {[40, 75, 30, 90, 60, 100, 45, 80, 55, 95, 35, 70, 50, 85].map((height, idx) => {
                        const barProgress = (idx / 14) * 100;
                        const isPassed = barProgress <= progressPercent;
                        return (
                            <div
                                key={idx}
                                className={`w-1 rounded-full transition-all duration-150 ${isPassed ? (isMe ? 'bg-white' : 'bg-indigo-400') : (isMe ? 'bg-white/30' : 'bg-gray-600')}`}
                                style={{
                                    height: isPlaying ? `${Math.max(20, Math.sin(idx + currentTime * 5) * 40 + height * 0.6)}%` : `${height}%`
                                }}
                            />
                        );
                    })}
                </div>

                <div className="flex items-center justify-between text-[10px] opacity-80 font-mono">
                    <span>{formatTime(currentTime)}</span>
                    <span>{duration ? formatTime(duration) : 'Voice Note'}</span>
                </div>
            </div>

            {/* Speed Toggle Pill (1x / 1.5x / 2x) */}
            <button
                type="button"
                onClick={toggleSpeed}
                className={`px-2 py-1 rounded-full text-[10px] font-black uppercase border transition-all cursor-pointer ${isMe ? 'bg-white/20 hover:bg-white/30 text-white border-white/30' : 'bg-gray-700 hover:bg-gray-600 text-indigo-300 border-indigo-500/30'}`}
                title="Change playback speed"
            >
                {playbackRate}x
            </button>
        </div>
    );
};

const rotateSize = (width: number, height: number, rotation: number) => {
    const rotRad = (rotation * Math.PI) / 180;
    return {
        width: Math.abs(Math.sin(rotRad) * height) + Math.abs(Math.cos(rotRad) * width),
        height: Math.abs(Math.sin(rotRad) * width) + Math.abs(Math.cos(rotRad) * height),
    };
};

const getCroppedImg = (
    imageSrc: string,
    pixelCrop: any,
    rotation: number = 0,
    filter: string = 'none'
): Promise<Blob> => {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.src = imageSrc;
        image.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error('No 2d context'));
                return;
            }

            const rotRad = (rotation * Math.PI) / 180;
            const { width: bWidth, height: bHeight } = rotateSize(
                image.width,
                image.height,
                rotation
            );

            canvas.width = bWidth;
            canvas.height = bHeight;

            ctx.translate(bWidth / 2, bHeight / 2);
            ctx.rotate(rotRad);
            ctx.translate(-image.width / 2, -image.height / 2);

            ctx.drawImage(image, 0, 0);

            const croppedCanvas = document.createElement('canvas');
            const croppedCtx = croppedCanvas.getContext('2d');
            if (!croppedCtx) {
                reject(new Error('No 2d context for crop'));
                return;
            }

            croppedCanvas.width = pixelCrop.width;
            croppedCanvas.height = pixelCrop.height;

            if (filter !== 'none') {
                croppedCtx.filter = filter;
            }

            croppedCtx.drawImage(
                canvas,
                pixelCrop.x,
                pixelCrop.y,
                pixelCrop.width,
                pixelCrop.height,
                0,
                0,
                pixelCrop.width,
                pixelCrop.height
            );

            croppedCanvas.toBlob((blob) => {
                if (!blob) {
                    reject(new Error('Canvas is empty'));
                    return;
                }
                resolve(blob);
            }, 'image/jpeg', 0.9);
        };
        image.onerror = (err) => reject(err);
    });
};

const resolveMediaUrl = (url: string): string => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
        return url;
    }
    const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const envUrl = process.env.NEXT_PUBLIC_API_URL;
    const base = (envUrl && !envUrl.includes('onrender.com')) ? envUrl : (isLocal ? 'http://localhost:4000' : 'https://lifepartner-backend-295663053086.asia-south1.run.app');
    return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
};

const getYoutubeId = (text: string): string | null => {
    if (!text) return null;
    const standardMatch = text.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
    if (standardMatch) return standardMatch[1];
    
    const shortsMatch = text.match(/youtube\.com\/shorts\/([^"&?\/ ]{11})/i);
    if (shortsMatch) return shortsMatch[1];

    return null;
};

const YoutubeEmbedCard = ({ videoId, onFullscreen }: { videoId: string, onFullscreen: (id: string) => void }) => {
    const [isPlaying, setIsPlaying] = useState(false);

    return (
        <div className="relative w-[min(260px,calc(100vw-88px))] aspect-video sm:w-[320px] sm:h-[180px] rounded-xl overflow-hidden bg-black/10 border border-black/10 dark:border-white/10 shadow-sm mt-1 shrink-0 group">
            {isPlaying ? (
                <iframe
                    src={`https://www.youtube.com/embed/${videoId}?autoplay=1`}
                    className="w-full h-full rounded-xl"
                    frameBorder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                ></iframe>
            ) : (
                <div className="relative w-full h-full cursor-pointer" onClick={() => setIsPlaying(true)}>
                    <img 
                        src={`https://img.youtube.com/vi/${videoId}/mqdefault.jpg`} 
                        className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-300"
                        alt="YouTube Video Thumbnail"
                    />
                    
                    <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/35 transition-colors">
                        <div className="w-14 h-10 bg-red-600/90 group-hover:bg-red-600 hover:scale-110 text-white rounded-xl flex items-center justify-center transition-all shadow-lg">
                            <span className="text-xl leading-none">▶</span>
                        </div>
                    </div>

                    <button 
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onFullscreen(videoId);
                        }}
                        className="absolute bottom-2 right-2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-lg backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all border border-white/20 shadow-md flex items-center justify-center cursor-pointer"
                        title="Play in fullscreen modal"
                    >
                        <Maximize2 size={14} />
                    </button>
                </div>
            )}
        </div>
    );
};

export default function ChatWindow({ connectionId, partner, initialMessage, onClose, onVideoCall, onAudioCall, className, isCallMode = false, onMessagesRead, onMessageSent }: ChatWindowProps) {
    const { socket, onlineUsers } = useSocket() as any;
    const { user, login, updateUser } = useAuth() as any;
    const { startCall } = useCall();
    const toast = useToast();
    
    // Media & Recording State
    const [isRecording, setIsRecording] = useState(false);
    const [recordingTime, setRecordingTime] = useState(0);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<BlobPart[]>([]);
    const recordingTimerRef = useRef<NodeJS.Timeout>();
    const longPressTimerRef = useRef<any>(null);
    const swipeStartRef = useRef<{ x: number; y: number; msgId: string } | null>(null);
    const [swipeReplyState, setSwipeReplyState] = useState<{ msgId: string; offsetX: number } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [isUploadingMedia, setIsUploadingMedia] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const isSendingMediaRef = useRef(false);
    const isSendingMessageRef = useRef(false);
    const [nowTime, setNowTime] = useState<number>(Date.now());
    
    // Internal state for partner info to handle missing query params
    const [partnerInfo, setPartnerInfo] = useState(partner);

    useEffect(() => {
        if (partner) {
            setPartnerInfo(partner);
        }
    }, [partner?.id, partner?.name, partner?.photoUrl]);

    // Sync active chat session with Socket backend, Android Bridge, and global window state
    // so push notifications are completely suppressed while user is actively viewing this conversation
    useEffect(() => {
        if (!partner?.id) return;
        const partnerId = partner.id;
        const connId = connectionId || partnerId;
        const myUserId = user?.id || user?.userId || (typeof window !== 'undefined' ? (localStorage.getItem('userId') || localStorage.getItem('user_id')) : null);

        const syncChatActive = (isActive: boolean) => {
            if (typeof window === 'undefined') return;
            (window as any).__activeChatPartnerId = isActive ? partnerId : null;
            try {
                if (isActive) {
                    localStorage.setItem('active_chat_id', partnerId);
                } else {
                    localStorage.removeItem('active_chat_id');
                }
            } catch (_) {}

            // Keep service worker active-chat suppression accurate even for in-page /dashboard modals
            if ('caches' in window) {
                caches.open('auth-token').then(cache => {
                    return cache.put('/active-chat', new Response(JSON.stringify({
                        partnerId: isActive ? partnerId : null,
                        timestamp: Date.now()
                    })));
                }).catch(() => {});
            }

            // Dismiss stale Web Push notifications for this conversation on focus/open (WhatsApp behavior)
            if (isActive && 'serviceWorker' in navigator) {
                navigator.serviceWorker.ready.then(reg => {
                    return reg.getNotifications({ tag: `chat_${partnerId.toLowerCase()}` }).then(list => {
                        list.forEach(n => n.close());
                    });
                }).catch(() => {});
            }

            const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
            if (bridge && typeof bridge.setActiveChat === 'function') {
                bridge.setActiveChat(isActive ? `${partnerId},${connId}` : null);
            }

            if (socket) {
                if (isActive) {
                    socket.emit('enter_chat', { partnerId, userId: myUserId, connectionId: connId });
                } else {
                    socket.emit('leave_chat', { partnerId, userId: myUserId });
                }
            }
        };

        const syncVisibleChatState = async () => {
            try {
                const latestHistory = await api.chat.getHistory(partnerId);
                if (Array.isArray(latestHistory)) {
                    setMessages(latestHistory);
                }
                await api.chat.markRead(partnerId);
                if (onMessagesRead) onMessagesRead();
            } catch (_) {}
        };

        // Notify socket and native layer that we are actively chatting with this partner
        syncChatActive(true);

        const handleSocketConnect = () => {
            syncChatActive(true);
            syncVisibleChatState();
        };
        if (socket) {
            socket.on('connect', handleSocketConnect);
        }

        const handleVisibilityChange = () => {
            const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
            if (document.visibilityState === 'hidden') {
                syncChatActive(false);
                if (bridge && typeof bridge.setAppForeground === 'function') {
                    bridge.setAppForeground(false);
                }
            } else if (document.visibilityState === 'visible') {
                syncChatActive(true);
                syncVisibleChatState();
                if (bridge && typeof bridge.setAppForeground === 'function') {
                    bridge.setAppForeground(true);
                }
            }
        };

        // Sync inline push replies & likes from Web Service Workers and Android RemoteInput immediately
        const handleExternalChatSync = (rawPayload: any) => {
            const payload = rawPayload?.detail || rawPayload;
            if (!payload || !payload.type) return;
            const payloadPartner = String(payload.connId || payload.partnerId || '').trim().toLowerCase();
            if (!payloadPartner || payloadPartner !== partnerId.toLowerCase()) return;

            if (payload.type === 'SW_REPLY_SENT' || payload.type === 'NATIVE_REPLY_SENT' || payload.text) {
                const replyMsg = payload.message || {
                    id: `push_reply_${payload.timestamp || Date.now()}`,
                    text: payload.text || '',
                    senderId: myUserId || 'me',
                    timestamp: new Date(payload.timestamp || Date.now()).toISOString(),
                    status: 'sent'
                };
                if (replyMsg.text) {
                    setMessages(prev => {
                        if (prev.some(m => m.id === replyMsg.id)) return prev;
                        return [...prev, replyMsg];
                    });
                }
                if (onMessagesRead) onMessagesRead();
                // Fetch canonical DB ID + latest partner replies silently
                syncVisibleChatState();
            } else if (payload.type === 'SW_LIKE_SENT' && payload.messageId) {
                setMessages(prev => prev.map(m =>
                    m.id === payload.messageId
                        ? {
                            ...m,
                            is_liked: true,
                            reactions: { ...(m.reactions || {}), [myUserId || 'me']: '❤️' }
                        }
                        : m
                ));
            }
        };

        let bc: BroadcastChannel | null = null;
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                bc = new BroadcastChannel('lp_chat_sync');
                bc.onmessage = (e) => handleExternalChatSync(e.data);
            }
        } catch (_) {}

        const swMessageHandler = (e: MessageEvent) => handleExternalChatSync(e.data);
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            navigator.serviceWorker.addEventListener('message', swMessageHandler);
        }
        window.addEventListener('lp_native_reply_sent', handleExternalChatSync);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('lp_native_reply_sent', handleExternalChatSync);
            if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
                navigator.serviceWorker.removeEventListener('message', swMessageHandler);
            }
            if (bc) {
                try { bc.close(); } catch (_) {}
            }
            if (socket) {
                socket.off('connect', handleSocketConnect);
            }
            syncChatActive(false);
        };
    }, [partner?.id, socket, user?.id]);

    // Mute State
    const [isMuted, setIsMuted] = useState<boolean>(() => {
        const mutedUsers = user?.muted_users || [];
        return mutedUsers.includes(partner.id);
    });
    const [isMuting, setIsMuting] = useState(false);

    const [messages, setMessages] = useState<any[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(true);
    const [inputText, setInputText] = useState(initialMessage || "");
    const [isTyping, setIsTyping] = useState(false);

    useEffect(() => {
        if (initialMessage) {
            setInputText(initialMessage);
        }
    }, [initialMessage]);
    const [fullscreenMedia, setFullscreenMedia] = useState<{ 
        url: string; 
        type: 'image' | 'video'; 
        texts?: any[];
        creator?: { id: string; name: string; photoUrl: string };
    } | null>(null);
    const [fullscreenYoutubeId, setFullscreenYoutubeId] = useState<string | null>(null);
    const [stagedStoryTrack, setStagedStoryTrack] = useState<{ title: string; artist: string; coverUrl: string; audioUrl: string } | null>(null);
    const [isIncognito, setIsIncognito] = useState(false);
    const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
    const [activeMsgId, setActiveMsgId] = useState<string | null>(null);
    const [deleteMenuMsgId, setDeleteMenuMsgId] = useState<string | null>(null);
    const [replyTo, setReplyTo] = useState<{ id: string; text: string; senderName: string } | null>(null);
    const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
    const [isSearchingChat, setIsSearchingChat] = useState(false);
    const [chatSearchQuery, setChatSearchQuery] = useState('');
    const [currentSearchIndex, setCurrentSearchIndex] = useState(0);

    const searchMatchingMsgIds = useMemo(() => {
        if (!chatSearchQuery.trim()) return [];
        const q = chatSearchQuery.toLowerCase();
        return messages
            .filter(m => typeof m.text === 'string' && m.text.toLowerCase().includes(q))
            .map(m => m.id);
    }, [chatSearchQuery, messages]);

    useEffect(() => {
        if (searchMatchingMsgIds.length > 0) {
            setCurrentSearchIndex(0);
            scrollToMessage(searchMatchingMsgIds[0]);
        }
    }, [searchMatchingMsgIds]);

    const handleNextSearchMatch = () => {
        if (searchMatchingMsgIds.length === 0) return;
        const nextIdx = (currentSearchIndex + 1) % searchMatchingMsgIds.length;
        setCurrentSearchIndex(nextIdx);
        scrollToMessage(searchMatchingMsgIds[nextIdx]);
    };

    const handlePrevSearchMatch = () => {
        if (searchMatchingMsgIds.length === 0) return;
        const prevIdx = (currentSearchIndex - 1 + searchMatchingMsgIds.length) % searchMatchingMsgIds.length;
        setCurrentSearchIndex(prevIdx);
        scrollToMessage(searchMatchingMsgIds[prevIdx]);
    };

    const [showJukebox, setShowJukebox] = useState(false);
    const syncedAudioRef = useRef<HTMLAudioElement | null>(null);
    const [activeSyncedTrack, setActiveSyncedTrack] = useState<{
        title: string;
        artist: string;
        coverUrl: string;
        audioUrl: string;
        videoUrl?: string;
        isPlaying: boolean;
    } | null>(null);

    const toggleActiveSyncedTrack = () => {
        if (!activeSyncedTrack) return;
        if (syncedAudioRef.current) {
            if (activeSyncedTrack.isPlaying) {
                syncedAudioRef.current.pause();
                setActiveSyncedTrack(prev => prev ? { ...prev, isPlaying: false } : null);
            } else {
                syncedAudioRef.current.play().then(() => {
                    setActiveSyncedTrack(prev => prev ? { ...prev, isPlaying: true } : null);
                }).catch(() => {});
            }
        } else if (activeSyncedTrack.audioUrl) {
            const audio = new Audio(activeSyncedTrack.audioUrl);
            syncedAudioRef.current = audio;
            audio.volume = 0.8;
            audio.onended = () => {
                setActiveSyncedTrack(null);
                syncedAudioRef.current = null;
            };
            audio.play().then(() => {
                setActiveSyncedTrack(prev => prev ? { ...prev, isPlaying: true } : null);
            }).catch(() => {});
        }
    };

    const stopActiveSyncedTrack = () => {
        if (syncedAudioRef.current) {
            syncedAudioRef.current.pause();
            syncedAudioRef.current = null;
        }
        if (socket && partner.id) {
            socket.emit("music_stop_sync", { to: partner.id });
        }
        setActiveSyncedTrack(null);
    };
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const headerMenuRef = useRef<HTMLDivElement>(null);
    const attachmentMenuRef = useRef<HTMLDivElement>(null);
    const typingTimeoutRef = useRef<NodeJS.Timeout>();
    const lastEmitTypingRef = useRef<number>(0);

    const formRef = useRef<HTMLFormElement>(null);
    const { isMobile, isKeyboardOpen, viewportHeight, viewportTop } = useVisualViewport();

    // Dynamically dock chat window onto the visual viewport so the mobile virtual keyboard NEVER hides input or typed text
    const mobileViewportStyle = useMemo<React.CSSProperties>(() => {
        if (isCallMode) return {};
        if (isMobile && viewportHeight > 0) {
            return {
                position: 'fixed',
                top: `${Math.max(0, viewportTop)}px`,
                left: 0,
                right: 0,
                width: '100%',
                maxWidth: '100%',
                height: `${viewportHeight}px`,
                maxHeight: `${viewportHeight}px`,
                bottom: 'auto',
                zIndex: 2000,
                borderRadius: isKeyboardOpen ? 0 : undefined,
            };
        }
        return {};
    }, [isMobile, isKeyboardOpen, viewportHeight, viewportTop, isCallMode]);

    // Prevent background page bouncing/scrolling behind mobile chat modal
    useEffect(() => {
        if (typeof window === 'undefined' || !isMobile || isCallMode) return;
        const originalHtmlOverflow = document.documentElement.style.overflow;
        const originalBodyOverflow = document.body.style.overflow;
        const originalOverscroll = document.body.style.overscrollBehavior;
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        document.body.style.overscrollBehavior = 'none';
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        return () => {
            document.documentElement.style.overflow = originalHtmlOverflow;
            document.body.style.overflow = originalBodyOverflow;
            document.body.style.overscrollBehavior = originalOverscroll;
        };
    }, [isMobile, isCallMode]);

    // Auto-grow message textarea smoothly up to ~5 lines and collapse back on send
    useEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = 'auto';
        const maxHeight = isMobile ? 120 : 144;
        const nextHeight = Math.min(el.scrollHeight, maxHeight);
        el.style.height = `${nextHeight}px`;
        el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
    }, [inputText, isMobile]);

    // Keep chat scrolled to the bottom when mobile keyboard opens if user wasn't scrolled up reading history
    useEffect(() => {
        if (!isMobile || !isKeyboardOpen || !scrollRef.current) return;
        const timer1 = setTimeout(() => {
            if (scrollRef.current && !isUserScrollingRef.current) {
                scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
            }
        }, 60);
        const timer2 = setTimeout(() => {
            if (scrollRef.current && !isUserScrollingRef.current) {
                scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
            }
        }, 280);
        return () => {
            clearTimeout(timer1);
            clearTimeout(timer2);
        };
    }, [isMobile, isKeyboardOpen]);
    const [emojiPickerMsgId, setEmojiPickerMsgId] = useState<string | null>(null);
    const [stagedFile, setStagedFile] = useState<File | null>(null);
    const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
    const [showImageEditor, setShowImageEditor] = useState(false);
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
    const [activeFilter, setActiveFilter] = useState('none');
    const [isEditingImage, setIsEditingImage] = useState(false);

    // Garbage collect staged object URL to prevent memory leaks
    useEffect(() => {
        return () => {
            if (stagedPreviewUrl) {
                URL.revokeObjectURL(stagedPreviewUrl);
            }
        };
    }, [stagedPreviewUrl]);

    const onCropComplete = useCallback((croppedArea: any, croppedAreaPixels: any) => {
        setCroppedAreaPixels(croppedAreaPixels);
    }, []);

    const handleSaveEditedImage = async (shouldSend: boolean = false) => {
        if (!croppedAreaPixels || isEditingImage || !stagedPreviewUrl || !stagedFile) return;
        setIsEditingImage(true);
        
        let fileToUpload: File | null = null;
        let previewToClear: string | null = stagedPreviewUrl;
        
        try {
            const croppedBlob = await getCroppedImg(
                stagedPreviewUrl,
                croppedAreaPixels,
                rotation,
                activeFilter
            );
            
            fileToUpload = new File([croppedBlob], stagedFile.name || 'edited-image.jpg', {
                type: 'image/jpeg',
                lastModified: Date.now()
            });

            if (shouldSend) {
                setShowImageEditor(false);
                setIsUploadingMedia(true);
                setUploadProgress(0);
                
                try {
                    const res = await api.chat.uploadMedia(fileToUpload, (percent) => setUploadProgress(percent));
                    if (res.url) {
                        setStagedFile(null);
                        setStagedPreviewUrl(null);
                        if (previewToClear) {
                            URL.revokeObjectURL(previewToClear);
                        }
                        
                        await handleSend(undefined, `[IMAGE]${res.url}`);
                        if (inputText.trim()) {
                            await handleSend(undefined, inputText);
                        }
                        toast.success("Attachment edited and sent!");
                    }
                } catch (uploadErr: any) {
                    toast.error(`Direct send failed: ${uploadErr.message || 'Unknown error'}`);
                    setStagedFile(fileToUpload);
                    setStagedPreviewUrl(URL.createObjectURL(croppedBlob));
                } finally {
                    setIsUploadingMedia(false);
                    setUploadProgress(null);
                }
            } else {
                if (stagedPreviewUrl) {
                    URL.revokeObjectURL(stagedPreviewUrl);
                }
                setStagedFile(fileToUpload);
                setStagedPreviewUrl(URL.createObjectURL(croppedBlob));
                toast.success("Image edited successfully");
                setShowImageEditor(false);
            }
        } catch (err: any) {
            toast.error(`Editing failed: ${err.message || 'Unknown error'}`);
            console.error("Image editing error:", err);
        } finally {
            setIsEditingImage(false);
        }
    };

    const QUICK_EMOJIS = ['❤️', '😂', '😮', '😢', '🙏', '👍', '🔥', '🤩'];

    // Scroll to a message and blink-highlight it
    const scrollToMessage = (msgId: string) => {
        const el = document.querySelector(`[data-msg-id="${msgId}"]`) as HTMLElement | null;
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(msgId);
        // Remove the highlight after animation completes
        setTimeout(() => setHighlightedMsgId(null), 1500);
    };

    // Stable reply initiator: eliminates flickering, scroll jumps, and layout shifts
    const handleInitiateReply = (msg: any, senderName: string) => {
        const scrollEl = scrollRef.current;
        const prevScrollTop = scrollEl ? scrollEl.scrollTop : 0;
        
        setReplyTo({ id: msg.id, text: msg.text, senderName });
        setActiveMsgId(null);
        setEmojiPickerMsgId(null);

        // Keep scroll view stable: if user was near bottom, pin them to bottom; otherwise preserve scroll
        if (scrollEl) {
            requestAnimationFrame(() => {
                const isNearBottom = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight < 120;
                if (isNearBottom) {
                    scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior: 'auto' });
                } else {
                    scrollEl.scrollTop = prevScrollTop;
                }
            });
        }

        // Focus without delayed 50ms setTimeout that causes secondary layout/keyboard bounce
        requestAnimationFrame(() => {
            inputRef.current?.focus({ preventScroll: true });
        });
    };

    const handleCancelReply = () => {
        const scrollEl = scrollRef.current;
        const prevScrollTop = scrollEl ? scrollEl.scrollTop : 0;
        setReplyTo(null);
        if (scrollEl) {
            requestAnimationFrame(() => {
                scrollEl.scrollTop = prevScrollTop;
            });
        }
    };

    const getStickerAnimation = (url: string) => {
        return '';
    };

    const handleDownloadWebpChat = async (url: string, e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            const response = await fetch(url);
            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            const parts = url.split('/');
            const emojiId = parts[parts.length - 2] || 'sticker';
            
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = `sticker_${emojiId}.webp`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(blobUrl);
            toast.success("Downloaded sticker to your device!");
        } catch (error) {
            console.error("Failed to download sticker file", error);
            window.open(url, '_blank');
        }
    };

    const handleSaveStickerToLibrary = async (url: string, e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            const me = await api.profile.getMe();
            const currentSaved: string[] = me.savedStickers || [];
            if (currentSaved.includes(url)) {
                toast.success("Sticker is already in your library!");
                return;
            }
            const updated = [url, ...currentSaved];
            await api.profile.updateProfile({ savedStickers: updated });
            toast.success("Sticker saved to your library!");
        } catch (err: any) {
            toast.error("Failed to save sticker to library");
        }
    };

    const [showGame, setShowGame] = useState(false);
    const [gameMode, setGameMode] = useState<'snakes' | 'quiz' | 'scenario'>('snakes');
    const [showGiftModal, setShowGiftModal] = useState(false);
    const [showStickers, setShowStickers] = useState(false);
    const [showInstantCamera, setShowInstantCamera] = useState(false);
    const [viewingInstantId, setViewingInstantId] = useState<string | null>(null);
    const [viewingInstantUrl, setViewingInstantUrl] = useState<string | null>(null);
    const [viewingInstantIsOwn, setViewingInstantIsOwn] = useState<boolean>(false);

    // Profile View State
    const [showProfile, setShowProfile] = useState(false);
    const [fullProfile, setFullProfile] = useState<any>(null);

    // AI Wingman State
    const [loadingAi, setLoadingAi] = useState(false);
    const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
    
    // Safety & Date Mode
    const [showDateModal, setShowDateModal] = useState(false);
    const [dateForm, setDateForm] = useState({ location: '', date: '' });
    const [dateLoading, setDateLoading] = useState(false);

    const [showHeaderMenu, setShowHeaderMenu] = useState(false);
    const [showClearChatModal, setShowClearChatModal] = useState(false);
    const [showBlockModal, setShowBlockModal] = useState(false);
    const [blockReason, setBlockReason] = useState("Inappropriate or offensive messages");
    const [blockDetails, setBlockDetails] = useState("");
    const [reportedMessageSnippet, setReportedMessageSnippet] = useState<string | null>(null);
    const [alsoReportUser, setAlsoReportUser] = useState(true);
    const [isBlocking, setIsBlocking] = useState(false);

    // Automatically close menus, emoji picker, sticker picker, or message actions when scrolling the chat or clicking outside
    useEffect(() => {
        if (!showHeaderMenu && !showAttachmentMenu && !emojiPickerMsgId && !activeMsgId && !showStickers) return;

        const handleClickOutside = (e: MouseEvent | TouchEvent) => {
            const target = e.target as Node;
            if (showHeaderMenu && headerMenuRef.current && !headerMenuRef.current.contains(target)) {
                setShowHeaderMenu(false);
            }
            if (showAttachmentMenu && attachmentMenuRef.current && !attachmentMenuRef.current.contains(target)) {
                setShowAttachmentMenu(false);
            }
            if (showStickers && !(target as HTMLElement)?.closest?.('.sticker-picker-container') && !(target as HTMLElement)?.closest?.('.sticker-picker-toggle')) {
                setShowStickers(false);
            }
            if (emojiPickerMsgId && !(target as HTMLElement)?.closest?.('.emoji-picker-container')) {
                setEmojiPickerMsgId(null);
            }
            if (activeMsgId && !(target as HTMLElement)?.closest?.('.message-action-bar') && !(target as HTMLElement)?.closest?.('.message-row-actions')) {
                setActiveMsgId(null);
            }
        };

        const handleScroll = (e: Event) => {
            // Don't close if user is scrolling inside menus
            if (headerMenuRef.current && headerMenuRef.current.contains(e.target as Node)) return;
            if (attachmentMenuRef.current && attachmentMenuRef.current.contains(e.target as Node)) return;

            if (showHeaderMenu) setShowHeaderMenu(false);
            if (showAttachmentMenu) setShowAttachmentMenu(false);
            if (showStickers) setShowStickers(false);
            if (emojiPickerMsgId) setEmojiPickerMsgId(null);
            if (activeMsgId) setActiveMsgId(null);
        };

        const scrollEl = scrollRef.current;
        if (scrollEl) {
            scrollEl.addEventListener('scroll', handleScroll, { passive: true });
        }
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('touchstart', handleClickOutside, { passive: true });

        return () => {
            if (scrollEl) {
                scrollEl.removeEventListener('scroll', handleScroll);
            }
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
        };
    }, [showHeaderMenu, showAttachmentMenu, emojiPickerMsgId, activeMsgId, showStickers]);

    const handleClearChat = async (mode: 'me' | 'everyone') => {
        try {
            await api.chat.clearHistory(partner.id, mode);
            setMessages([]);
            setShowClearChatModal(false);
            toast.success(mode === 'everyone' ? "Chat cleared for everyone" : "Chat history cleared");
        } catch (e) {
            toast.error("Failed to clear chat history");
        }
    };

    const handleCopyMessage = (text: string, e?: React.MouseEvent) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!text) return;
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => {
                toast.success("Message copied to clipboard!");
            }).catch(() => {
                try {
                    const textArea = document.createElement("textarea");
                    textArea.value = text;
                    textArea.style.position = "fixed";
                    textArea.style.opacity = "0";
                    document.body.appendChild(textArea);
                    textArea.select();
                    document.execCommand("copy");
                    document.body.removeChild(textArea);
                    toast.success("Message copied to clipboard!");
                } catch (_) {
                    toast.error("Failed to copy");
                }
            });
        } else {
            try {
                const textArea = document.createElement("textarea");
                textArea.value = text;
                textArea.style.position = "fixed";
                textArea.style.opacity = "0";
                document.body.appendChild(textArea);
                textArea.select();
                document.execCommand("copy");
                document.body.removeChild(textArea);
                toast.success("Message copied to clipboard!");
            } catch (_) {
                toast.error("Failed to copy");
            }
        }
    };

    const handleRetry = async (failedMsg: any) => {
        if (!failedMsg || !failedMsg.text) return;
        setMessages(prev => prev.filter(m => m.id !== failedMsg.id));
        await handleSend(undefined, failedMsg.text);
    };

    const startRecording = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mimeType = (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm'))
                ? 'audio/webm'
                : (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/mp4'))
                    ? 'audio/mp4'
                    : '';
            const recorderOptions = mimeType ? { mimeType } : undefined;
            const mediaRecorder = new MediaRecorder(stream, recorderOptions);
            mediaRecorderRef.current = mediaRecorder;
            audioChunksRef.current = [];

            mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) audioChunksRef.current.push(event.data);
            };

            mediaRecorder.onstop = async () => {
                const blobType = mimeType || 'audio/webm';
                const audioFileExt = mimeType === 'audio/mp4' ? 'audio.mp4' : 'audio.webm';
                const audioBlob = new Blob(audioChunksRef.current, { type: blobType });
                stream.getTracks().forEach(track => track.stop());
                
                setIsUploadingMedia(true);
                setUploadProgress(0);
                try {
                    const audioFile = new File([audioBlob], audioFileExt, { type: blobType });
                    const res = await api.chat.uploadMedia(audioFile, (percent) => setUploadProgress(percent));
                    if (res.url) handleSend(undefined, `[AUDIO]${res.url}`);
                } catch (e: any) {
                    toast.error(`Audio upload failed: ${e.message || 'Unknown error'}`);
                } finally {
                    setIsUploadingMedia(false);
                    setUploadProgress(null);
                }
                
                setIsRecording(false);
                setRecordingTime(0);
                clearInterval(recordingTimerRef.current);
            };

            mediaRecorder.start();
            setIsRecording(true);
            setRecordingTime(0);
            
            recordingTimerRef.current = setInterval(() => {
                setRecordingTime(prev => {
                    if (prev >= 59) {
                        stopRecording();
                        return 60;
                    }
                    return prev + 1;
                });
            }, 1000);
        } catch (e) {
            console.error("Microphone access denied", e);
            toast.error("Microphone access denied");
        }
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
        }
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        
        if (stagedPreviewUrl) {
            URL.revokeObjectURL(stagedPreviewUrl);
        }
        
        setStagedFile(file);
        setStagedPreviewUrl(URL.createObjectURL(file));
        
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleViewAnyProfile = async (targetUserId: string, fallbackName?: string, fallbackPhoto?: string) => {
        if (!targetUserId || targetUserId === 'me' || targetUserId === user?.id || targetUserId === user?.userId) {
            return; // Can't view own profile modal from here
        }
        
        // Optimistic UI: open modal instantly with basic profile details
        const isPartner = targetUserId === partner.id || targetUserId === partnerInfo.id;
        const optimisticProfile = isPartner
            ? partnerInfo
            : {
                id: targetUserId,
                name: fallbackName || 'User',
                photoUrl: fallbackPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(fallbackName || 'User')}`,
                bio: 'Loading full details...'
            };

        setFullProfile(optimisticProfile);
        setShowProfile(true);

        try {
            const data = await api.profile.getById(targetUserId);
            // Confirm we are still displaying the same profile
            setFullProfile(data);
        } catch (e) {
            console.error("Failed to fetch profile", e);
            // If API failed and we had no real details, close it or keep the optimistic model
            if (!isPartner && !fallbackName) {
                setShowProfile(false);
                toast.error("Failed to load user profile");
            }
        }
    };

    const handleViewProfile = async () => {
        await handleViewAnyProfile(partner.id);
    };

    const handleIcebreaker = async () => {
        setLoadingAi(true);
        try {
            const res = await api.ai.getIcebreaker(partner.id);
            if (res.suggestions && Array.isArray(res.suggestions)) {
                setAiSuggestions(res.suggestions);
            }
        } catch (e) {
            console.error("AI Error", e);
        } finally {
            setLoadingAi(false);
        }
    };

    const handleToggleMute = async () => {
        if (isMuting) return;
        setIsMuting(true);
        try {
            const res = await api.profile.toggleMute(partner.id);
            if (res.isMuted !== undefined) {
                setIsMuted(res.isMuted);
                
                // Update local auth context silently to persist state across dashboard views
                if (user) {
                    let newMuted = [...(user.muted_users || [])];
                    if (res.isMuted) {
                        if (!newMuted.includes(partner.id)) newMuted.push(partner.id);
                    } else {
                        newMuted = newMuted.filter((id: string) => id !== partner.id);
                    }
                    if (updateUser) {
                        updateUser({ muted_users: newMuted });
                    }
                }

                toast.success(res.isMuted ? "Notifications muted" : "Notifications unmuted");
            }
        } catch (err) {
            toast.error("Failed to update mute settings");
        } finally {
            setIsMuting(false);
        }
    };

    const handleDeleteMessage = async (msgId: string, mode: 'me' | 'everyone') => {
        try {
            await api.chat.deleteMessage(msgId, mode);
            setMessages(prev => prev.filter(m => m.id !== msgId));
        } catch (e) {
            toast.error("Failed to delete message");
        }
        setDeleteMenuMsgId(null);
    };

    // Debounce chat history cache writes so keystrokes & bursts don't stringify on main thread synchronously
    useEffect(() => {
        if (typeof window === 'undefined' || !partner.id) return;
        const timer = setTimeout(() => {
            try {
                localStorage.setItem(`chat_history_${partner.id}`, JSON.stringify(messages.slice(-150)));
            } catch (e) {
                console.error("Failed to write chat history to cache", e);
            }
        }, 450);
        return () => clearTimeout(timer);
    }, [messages, partner.id]);

    useEffect(() => {
        // Clear suggestions when switching partner/opening chat
        setAiSuggestions([]);

        // Optimistic SWR: Immediately load cached chat history to paint the conversation instantly
        let hasCache = false;
        if (typeof window !== 'undefined') {
            try {
                const cached = localStorage.getItem(`chat_history_${partner.id}`);
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        setMessages(parsed);
                        hasCache = true;
                    } else {
                        setMessages([]);
                    }
                } else {
                    setMessages([]);
                }
            } catch (e) {
                setMessages([]);
            }
        } else {
            setMessages([]);
        }

        setLoadingHistory(!hasCache);

        const loadHistory = async () => {
            try {
                // Backend expects User ID (partner.id), not Interaction ID
                const history = await api.chat.getHistory(partner.id);
                if (Array.isArray(history)) {
                    setMessages(history);
                }
                // Mark messages as read
                await api.chat.markRead(partner.id);
                if (onMessagesRead) onMessagesRead();
            } catch (e: any) {
                console.error("Chat history fetch error:", e);
                // Keep the cached messages if offline/network error, don't wipe them!
            } finally {
                setLoadingHistory(false);
            }
        };

        const loadProfileHeader = async () => {
            // Check if partner info has placeholders, and check local storage for instantaneous 0ms display
            const isNamePlaceholder = !partner.name || partner.name === 'Partner' || partner.name === 'User' || partner.name === 'Member';
            const isPhotoPlaceholder = !partner.photoUrl || 
                partner.photoUrl.includes('initials/svg') || 
                partner.photoUrl.includes('ui-avatars.com') || 
                partner.photoUrl.includes('dicebear.com') ||
                partner.photoUrl.includes('avatar-fallback');

            if (isNamePlaceholder || isPhotoPlaceholder) {
                try {
                    const cachedConns = typeof window !== 'undefined' ? (localStorage.getItem('connections_cache_v2') || localStorage.getItem('connections_cache_v1')) : null;
                    if (cachedConns) {
                        const parsedConns = JSON.parse(cachedConns);
                        const conns = Array.isArray(parsedConns) ? parsedConns : parsedConns?.data;
                        if (Array.isArray(conns)) {
                            const found = conns.find((c: any) => 
                                c?.partner?.id === partner.id || 
                                c?.partner?.userId === partner.id || 
                                c?.interactionId === partner.id ||
                                c?.id === partner.id
                            );
                            if (found?.partner) {
                                setPartnerInfo(prev => ({
                                    ...prev,
                                    name: found.partner.name || found.partner.full_name || prev.name,
                                    photoUrl: found.partner.photoUrl || found.partner.avatar_url || prev.photoUrl
                                }));
                            }
                        }
                    }
                } catch (e) {}
            }

            // Optimization: Skip backend round-trip only if authentic name & real photo are already verified
            if (!isNamePlaceholder && !isPhotoPlaceholder) {
                return;
            }
            try {
                const data = await api.profile.getById(partner.id);
                if (data) {
                    setPartnerInfo(prev => ({
                        ...prev,
                        name: data.name || data.full_name || prev.name,
                        photoUrl: data.photoUrl || data.avatar_url || prev.photoUrl
                    }));
                }
            } catch (err) {
                console.error("Failed to load header profile details", err);
            }
        };

        loadHistory();
        loadProfileHeader();
    }, [partner.id]);

    // Socket Listeners
    useEffect(() => {
        if (!socket) return;

        const handleReceiveMessage = (newMsg: any) => {
            const myId = user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : null);
            // Ignore my own messages from socket (handled optimistically)
            if (newMsg.senderId === 'me' || newMsg.senderId === myId) {
                return;
            }

            if (newMsg.senderId === partner.id) {
                setMessages(prev => {
                    if (prev.some(m => m.id === newMsg.id)) return prev;
                    // Resolve replyToId -> replyTo object so the receiver sees the reply preview
                    let enrichedMsg = { ...newMsg };
                    const isIncog = Boolean(newMsg.isIncognito || newMsg.isDisappearing || (typeof newMsg.text === 'string' && (newMsg.text.startsWith('[INCOGNITO]') || newMsg.text.startsWith('[DISAPPEARING]'))));
                    if (isIncog) {
                        enrichedMsg.isIncognito = true;
                        if (!enrichedMsg.expiresAt) {
                            enrichedMsg.expiresAt = Date.now() + 24 * 60 * 60 * 1000;
                        }
                    }
                    if (newMsg.replyToId && !newMsg.replyTo) {
                        // Prefer the replyToPreview sent directly from the backend (works even if message not yet in local state)
                        if (newMsg.replyToPreview) {
                            const myId = user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : null);
                            enrichedMsg.replyTo = {
                                id: newMsg.replyToPreview.id,
                                text: newMsg.replyToPreview.text,
                                senderName: newMsg.replyToPreview.senderId === partner.id ? partnerInfo.name : 'You'
                            };
                        } else {
                            // Fallback: search local messages
                            const original = prev.find(m => m.id === newMsg.replyToId);
                            if (original) {
                                enrichedMsg.replyTo = {
                                    id: original.id,
                                    text: original.text,
                                    senderName: original.senderId === partner.id ? partnerInfo.name : 'You'
                                };
                            }
                        }
                    }
                    return [...prev, enrichedMsg];
                });
                setIsTyping(false);

                // Immediately emit delivered receipt now that we received the message
                socket.emit("messageDelivered", {
                    messageId: newMsg.id,
                    senderId: partner.id
                });

                // If chat is open and visible on screen, automatically mark as read
                if (document.visibilityState === 'visible') {
                    api.chat.markRead(partner.id).catch(err => console.error("Auto-read failed", err));
                    if (onMessagesRead) onMessagesRead();
                }
            }
        };

        const handleTyping = (data: any) => {
            if (data.from === partner.id) {
                setIsTyping(true);
                if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                typingTimeoutRef.current = setTimeout(() => setIsTyping(false), 3000);
            }
        };

        const handleStatus = (data: any) => {
            // Can be for a single messageId, or a readerMode event for ALL messages
            setMessages(prev => prev.map(msg => {
                if (data.readerMode === partner.id || msg.id === data.messageId) {
                    return { ...msg, status: data.status };
                }
                return msg;
            }));
        };

        const handleLiked = (data: any) => {
            setMessages(prev => prev.map(msg => {
                if (msg.id === data.messageId) {
                    return { ...msg, is_liked: data.isLiked };
                }
                return msg;
            }));
        };

        const handleReaction = (data: any) => {
            setMessages(prev => prev.map(msg =>
                msg.id === data.messageId ? { ...msg, reactions: data.reactions } : msg
            ));
        };

        const handleDeleted = (data: any) => {
            setMessages(prev => prev.filter(msg => msg.id !== data.messageId));
        };

        const handleGameInvite = (data: { from: string; senderName: string; gameType?: string }) => {
            if (data.from === partner.id) {
                const mode: 'snakes' | 'quiz' | 'scenario' = data.gameType === 'quiz' ? 'quiz' : data.gameType === 'scenario' ? 'scenario' : 'snakes';
                const name = mode === 'quiz' ? 'Couple Quiz' : mode === 'scenario' ? 'AI Scenario' : 'Snakes & Ladders';
                toast.success(`🎮 ${data.senderName} invited you to play ${name}! Joining...`);
                setGameMode(mode);
                setShowGame(true);
                if (socket && partner.id) {
                    socket.emit("game_accept", { to: partner.id });
                }
            }
        };

        const handleGameAccept = (data: { from: string }) => {
            if (data.from === partner.id) {
                toast.success(`🟢 ${partner.name || 'Your partner'} joined the game session!`);
            }
        };

        const handleChatCleared = (data: { clearedBy: string }) => {
            if (data.clearedBy === partner.id) {
                setMessages([]);
                toast.info(`${partner.name || 'Your partner'} cleared the chat history`);
            }
        };

        socket.on("receiveMessage", handleReceiveMessage);
        socket.on("typing", handleTyping);
        socket.on("updateMessageStatus", handleStatus);
        socket.on("messageLiked", handleLiked);
        socket.on("messageReaction", handleReaction);
        socket.on("messageDeleted", handleDeleted);
        const handleMusicSync = (data: { from: string; title: string; artist: string; coverUrl: string; audioUrl: string; videoUrl?: string }) => {
            if (data.from === partner.id) {
                toast.success(`🎧 ${partnerInfo.name} started playing "${data.title}"! Playing together...`);
                if (data.audioUrl) {
                    if (syncedAudioRef.current) {
                        syncedAudioRef.current.pause();
                        syncedAudioRef.current = null;
                    }
                    const audio = new Audio(data.audioUrl);
                    syncedAudioRef.current = audio;
                    audio.volume = 0.8;
                    audio.onended = () => {
                        setActiveSyncedTrack(null);
                        syncedAudioRef.current = null;
                    };
                    audio.onerror = () => {
                        setActiveSyncedTrack(null);
                        syncedAudioRef.current = null;
                    };
                    audio.play().then(() => {
                        setActiveSyncedTrack({
                            title: data.title,
                            artist: data.artist,
                            coverUrl: data.coverUrl,
                            audioUrl: data.audioUrl,
                            videoUrl: data.videoUrl || '',
                            isPlaying: true
                        });
                    }).catch((err) => {
                        console.warn('[ChatWindow] Synced audio autoplay prevented:', err);
                        setActiveSyncedTrack({
                            title: data.title,
                            artist: data.artist,
                            coverUrl: data.coverUrl,
                            audioUrl: data.audioUrl,
                            videoUrl: data.videoUrl || '',
                            isPlaying: false
                        });
                    });
                }
            }
        };

        const handleMusicStopSync = (data: { from: string }) => {
            if (data.from === partner.id) {
                if (syncedAudioRef.current) {
                    syncedAudioRef.current.pause();
                    syncedAudioRef.current = null;
                }
                setActiveSyncedTrack(null);
                toast.info(`🎧 ${partnerInfo.name} stopped the synced music.`);
            }
        };

        const handleIncognitoToggle = (data: { from: string; enabled: boolean }) => {
            if (data.from === partner.id) {
                setIsIncognito(data.enabled);
                if (!data.enabled) {
                    toast.info(`⏳ ${partnerInfo.name} turned off Disappearing Chat.`);
                } else {
                    toast.info(`⏳ ${partnerInfo.name} turned on Disappearing Chat (Messages vanish after 24 hours)`);
                }
            }
        };

        const handleIncognitoVanish = (data: { messageId?: string }) => {
            if (data?.messageId) {
                setMessages(prev => prev.filter(m => m.id !== data.messageId));
            } else {
                setMessages(prev => prev.filter(m => !m.isIncognito && !m.is_incognito && !m.isDisappearing && !(typeof m.text === 'string' && (m.text.startsWith('[INCOGNITO]') || m.text.startsWith('[DISAPPEARING]')))));
            }
        };

        socket.on("chatCleared", handleChatCleared);
        socket.on("game_invite", handleGameInvite);
        socket.on("game_accept", handleGameAccept);
        socket.on("music_play_sync", handleMusicSync);
        socket.on("music_stop_sync", handleMusicStopSync);
        socket.on("incognito_toggle", handleIncognitoToggle);
        socket.on("disappearing_toggle", handleIncognitoToggle);
        socket.on("incognito_vanish", handleIncognitoVanish);
        socket.on("disappearing_vanish", handleIncognitoVanish);

        return () => {
            socket.off("receiveMessage", handleReceiveMessage);
            socket.off("typing", handleTyping);
            socket.off("updateMessageStatus", handleStatus);
            socket.off("messageLiked", handleLiked);
            socket.off("messageReaction", handleReaction);
            socket.off("messageDeleted", handleDeleted);
            socket.off("chatCleared", handleChatCleared);
            socket.off("game_invite", handleGameInvite);
            socket.off("game_accept", handleGameAccept);
            socket.off("music_play_sync", handleMusicSync);
            socket.off("music_stop_sync", handleMusicStopSync);
            socket.off("incognito_toggle", handleIncognitoToggle);
            socket.off("disappearing_toggle", handleIncognitoToggle);
            socket.off("incognito_vanish", handleIncognitoVanish);
            socket.off("disappearing_vanish", handleIncognitoVanish);
            if (syncedAudioRef.current) {
                syncedAudioRef.current.pause();
                syncedAudioRef.current = null;
            }
        };
    }, [socket, partner.id, user]);

    const hasDisappearingMessages = useMemo(
        () => messages.some(m => m.isIncognito || m.is_incognito || m.isDisappearing || (typeof m.text === 'string' && (m.text.startsWith('[INCOGNITO]') || m.text.startsWith('[DISAPPEARING]')))),
        [messages]
    );

    // Tick countdown timer ONLY when conversation actually contains disappearing messages
    useEffect(() => {
        if (!hasDisappearingMessages) return;
        const interval = setInterval(() => {
            const now = Date.now();
            setNowTime(now);
            setMessages(prev => {
                const expiredIds: string[] = [];
                const remaining = prev.filter(m => {
                    const isIncog = m.isIncognito || m.is_incognito || m.isDisappearing || (typeof m.text === 'string' && (m.text.startsWith('[INCOGNITO]') || m.text.startsWith('[DISAPPEARING]')));
                    if (isIncog) {
                        const expireAt = m.expiresAt || (m.timestamp ? new Date(m.timestamp).getTime() + 24 * 60 * 60 * 1000 : 0);
                        if (expireAt > 0 && now >= expireAt) {
                            if (m.id && !m.id.toString().startsWith('temp-')) {
                                expiredIds.push(m.id);
                            }
                            return false;
                        }
                    }
                    return true;
                });

                if (expiredIds.length > 0 && socket && partner?.id) {
                    expiredIds.forEach(id => {
                        socket.emit("disappearing_vanish", { to: partner.id, messageId: id });
                        socket.emit("incognito_vanish", { to: partner.id, messageId: id });
                    });
                }

                return remaining.length !== prev.length ? remaining : prev;
            });
        }, 1000);

        return () => clearInterval(interval);
    }, [hasDisappearingMessages, socket, partner?.id]);

    const prevMsgCountRef = useRef(0);
    const isUserScrollingRef = useRef(false);
    const [showScrollBottom, setShowScrollBottom] = useState(false);

    // Track manual scroll
    useEffect(() => {
        const el = scrollRef.current;
        if (!el) return;
        const onScroll = () => {
            const { scrollTop, scrollHeight, clientHeight } = el;
            const scrolledUp = scrollHeight - scrollTop - clientHeight > 150;
            isUserScrollingRef.current = scrolledUp;
            setShowScrollBottom(scrolledUp);
        };
        el.addEventListener('scroll', onScroll, { passive: true });
        return () => el.removeEventListener('scroll', onScroll);
    }, []);

    // Smart auto-scroll to bottom
    useEffect(() => {
        if (!scrollRef.current) return;
        const isInitialLoad = prevMsgCountRef.current === 0 && messages.length > 0;
        const lastMsg = messages[messages.length - 1];
        const isMyLatest = lastMsg?.senderId === 'me' || lastMsg?.senderId === user?.id;
        // Scroll if: first load, I sent a message, or user is already near the bottom
        if (isInitialLoad || isMyLatest || !isUserScrollingRef.current) {
            scrollRef.current.scrollTo({
                top: scrollRef.current.scrollHeight,
                behavior: isInitialLoad ? 'instant' : 'smooth'
            });
        }
        prevMsgCountRef.current = messages.length;
    }, [messages, isTyping]);

    const handleSend = async (e?: React.FormEvent, forcedText?: string) => {
        if (e) e.preventDefault();

        // Concurrency guard: prevent multiple triggers during active media upload
        if (isSendingMediaRef.current && !forcedText) return;

        // High-resiliency Staged Attachment Upload & Dispatch
        if (stagedFile && !forcedText) {
            if (isSendingMediaRef.current || isUploadingMedia) return;
            isSendingMediaRef.current = true;
            setIsUploadingMedia(true);
            setUploadProgress(0);

            const fileToUpload = stagedFile;
            const previewToClear = stagedPreviewUrl;
            const captionToSend = inputText;

            // Instantly clear staging states to prevent duplicate upload
            setStagedFile(null);
            setStagedPreviewUrl(null);
            if (fileInputRef.current) fileInputRef.current.value = '';

            try {
                const res = await api.chat.uploadMedia(fileToUpload, (percent) => setUploadProgress(percent));
                if (res.url) {
                    if (previewToClear) {
                        URL.revokeObjectURL(previewToClear);
                    }

                    const isVideo = fileToUpload.type.startsWith('video/') || (res.mimetype && res.mimetype.startsWith('video/'));
                    const tag = isVideo ? '[VIDEO]' : '[IMAGE]';
                    // Send the uploaded media attachment message
                    await handleSend(undefined, `${tag}${res.url}`);
                    
                    // If the user had written text, dispatch it sequentially as a caption!
                    if (captionToSend.trim()) {
                        setInputText("");
                        await handleSend(undefined, captionToSend);
                    }
                    toast.success(isVideo ? "Video sent!" : "Photo sent!");
                }
            } catch (err: any) {
                toast.error(`Attachment upload failed: ${err.message || 'Unknown error'}`);
                // High-resiliency error recovery: keep staged states intact
                setStagedFile(fileToUpload);
                setStagedPreviewUrl(previewToClear);
            } finally {
                isSendingMediaRef.current = false;
                setIsUploadingMedia(false);
                setUploadProgress(null);
            }
            return;
        }

        const textToSend = forcedText || inputText;
        if (!textToSend.trim()) return;

        // Dismiss any active AI suggestions drawer upon sending a message
        if (aiSuggestions.length > 0) {
            setAiSuggestions([]);
        }

        if (isSendingMessageRef.current) return;
        isSendingMessageRef.current = true;

        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
            try { navigator.vibrate(12); } catch (e) {}
        }

        if (!forcedText) setInputText("");

        const currentReply = replyTo;
        setReplyTo(null);

        const msgExpiresAt = isIncognito ? (Date.now() + 24 * 60 * 60 * 1000) : undefined;
        const tempMsg = {
            id: 'temp-' + Date.now(),
            text: textToSend,
            senderId: 'me',
            timestamp: new Date(),
            status: 'sending',
            replyTo: currentReply || undefined,
            isIncognito: isIncognito,
            expiresAt: msgExpiresAt
        };
        setMessages(prev => {
            // Deduplicate: avoid pushing duplicate tempMsg for identical text in quick succession
            const exists = prev.some(m => m.id?.toString().startsWith('temp-') && m.text === textToSend && m.senderId === 'me');
            if (exists) return prev;
            return [...prev, tempMsg];
        });
        // Force scroll to bottom on send
        isUserScrollingRef.current = false;

        try {
            const response = await api.chat.sendMessage(partner.id, textToSend, currentReply?.id, isIncognito);
            if (response && response.message) {
                setMessages(prev => prev.map(m => m.id === tempMsg.id ? { 
                    ...response.message, 
                    replyTo: currentReply || undefined,
                    expiresAt: response.message.expiresAt || msgExpiresAt
                } : m));
            }
            if (onMessageSent) onMessageSent(response?.message || { text: textToSend });
        } catch (err) {
            console.error("Send failed", err);
            setMessages(prev => prev.map(m => m.id === tempMsg.id ? { ...m, status: 'failed' } : m));
            toast.error("Message could not be sent. Tap retry to resend.");
        } finally {
            isSendingMessageRef.current = false;
        }
    };

    // Auto-close emoji picker after 3 seconds of inactivity
    useEffect(() => {
        if (emojiPickerMsgId) {
            const timer = setTimeout(() => {
                setEmojiPickerMsgId(null);
            }, 3000);
            return () => clearTimeout(timer);
        }
    }, [emojiPickerMsgId]);

    const handleReact = async (msgId: string, emoji: string) => {
        setEmojiPickerMsgId(null);
        // Fallback checks for legacy authentication states
        const uid = user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : null);
        if (!uid) {
            console.error("No user ID found for reaction");
            return;
        }
        // Optimistic update
        setMessages(prev => prev.map(m => {
            if (m.id !== msgId) return m;
            const reactions: Record<string, string> = { ...(m.reactions || {}) };
            if (reactions[uid] === emoji) {
                delete reactions[uid];
            } else {
                reactions[uid] = emoji;
            }
            return { ...m, reactions };
        }));
        try {
            const result = await api.chat.reactToMessage(msgId, emoji);
            if (result?.reactions) {
                setMessages(prev => prev.map(m => m.id === msgId ? { ...m, reactions: result.reactions } : m));
            }
        } catch (err) {
            console.error('React failed', err);
        }
    };

    const handleProposeDate = async () => {
        if (!dateForm.location || !dateForm.date) {
            return toast.error("Please provide both location and date time");
        }
        setDateLoading(true);
        try {
            const res = await api.post('/dates/propose', {
                receiver_id: partner.id,
                location_name: dateForm.location,
                date_time: dateForm.date
            });
            
            if (res.success) {
                toast.success("Date proposed safely!");
                setShowDateModal(false);
                setDateForm({ location: '', date: '' });
                api.chat.getHistory(partner.id).then(history => {
                    if (Array.isArray(history)) setMessages(history);
                });
            } else {
                toast.error(res.error || "Failed to propose date");
            }
        } catch (e: any) {
            toast.error(e?.message || "Network error proposing date");
        } finally {
            setDateLoading(false);
        }
    };

    const verifySafetyContact = async () => {
        try {
            const me = await api.profile.getMe();
            const md = typeof me.metadata === 'string' ? JSON.parse(me.metadata) : (me.metadata || {});
            if (!md?.emergency_contact?.email || !md?.emergency_contact?.phone) {
                toast.error("Safety First! Please add an Emergency Contact (Email & Phone) in your Profile Settings before you can schedule or accept dates.");
                return false;
            }
            return true;
        } catch (e) {
            toast.error("Failed to verify safety settings");
            return false;
        }
    };

    const handleDateResponse = async (dateId: string, status: 'accepted' | 'declined') => {
        if (status === 'accepted') {
            const isSafe = await verifySafetyContact();
            if (!isSafe) return;
        }
        try {
            const res = await api.post(`/dates/${dateId}/respond`, { status });
            
            if (res.success) {
                toast.success(`Date ${status}!`);
            } else {
                toast.error(res.error || "Failed to respond");
            }
        } catch (e: any) {
            toast.error(e?.message || "Network error");
        }
    };

    const handleCancelProposal = async (dateId: string) => {
        if (!confirm("Are you sure you want to cancel this date proposal?")) return;
        try {
            const res = await api.post(`/dates/${dateId}/cancel`, {});
            
            if (res.success) {
                toast.success("Proposal cancelled!");
            } else {
                toast.error(res.error || "Failed to cancel proposal");
            }
        } catch (e) {
            toast.error("Network error");
        }
    };

    // Open Block & Report Modal
    const handleOpenBlockModal = (messageSnippet?: string) => {
        setReportedMessageSnippet(messageSnippet || null);
        setBlockReason(messageSnippet ? "Inappropriate or offensive messages" : "Inappropriate or offensive messages");
        setBlockDetails("");
        setAlsoReportUser(true);
        setShowBlockModal(true);
        setShowHeaderMenu(false);
        setActiveMsgId(null);
    };

    // Confirm Block & Report Partner
    const handleConfirmBlock = async () => {
        if (isBlocking) return;
        setIsBlocking(true);
        try {
            // 1. Block user in backend (upsert block, delete matches & mutual interactions, clear cache)
            await api.interactions.blockUser(partner.id);

            // 2. Submit formal report if requested
            if (alsoReportUser) {
                const reportContent = reportedMessageSnippet 
                    ? `[Reported Inappropriate Message: "${reportedMessageSnippet.slice(0, 300)}"] ${blockDetails}`.trim()
                    : (blockDetails ? `${blockReason} - ${blockDetails}` : blockReason);
                try {
                    await api.interactions.reportUser(partner.id, blockReason, reportContent);
                } catch (reportErr) {
                    console.warn("Failed to record formal report:", reportErr);
                }
            }

            // 3. Emit socket notification if partner is connected
            if (socket && partner?.id) {
                socket.emit("user_blocked", { to: partner.id });
            }

            // 4. Dispatch local window event so parent dashboard immediately clears matches/connections
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('userBlocked', { detail: { blockedId: partner.id } }));
            }

            toast.success(`Blocked ${partnerInfo.name || 'user'}. They can no longer contact you.`);
            setShowBlockModal(false);
            onClose?.();
        } catch (e: any) {
            console.error("Failed to block user:", e);
            toast.error(e?.message || "Failed to block user. Please try again.");
        } finally {
            setIsBlocking(false);
        }
    };

    // Keep likeMessage for Android native backward compat
    const handleLikeMessage = async (msgId: string) => {
        handleReact(msgId, '❤️');
    };

    const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setInputText(e.target.value);
        if (socket) {
            const now = Date.now();
            if (now - lastEmitTypingRef.current > 2000) {
                socket.emit("typing", { to: partner.id, from: "me" });
                lastEmitTypingRef.current = now;
            }
        }
    };

    return (
        <div 
            style={mobileViewportStyle}
            className={className || `fixed inset-0 w-full h-[100dvh] md:inset-auto md:h-[min(640px,calc(100dvh-2rem))] md:w-[420px] md:bottom-4 md:right-4 bg-white dark:bg-gray-900 md:rounded-3xl rounded-none shadow-2xl flex flex-col border border-gray-100 dark:border-gray-800 overflow-hidden z-[2000] ${isMobile ? '' : 'md:animate-in md:fade-in md:zoom-in-95 md:duration-200'}`}
        >
            <style>{`
                @keyframes wiggle {
                    0%, 100% { transform: rotate(0deg); }
                    25% { transform: rotate(-5deg) scale(1.05); }
                    75% { transform: rotate(5deg) scale(1.05); }
                }
                .animate-wiggle:hover {
                    animation: wiggle 0.45s ease-in-out infinite;
                }
            `}</style>
            {/* Premium Header */}
            {!isCallMode && (
                <div className={`${isKeyboardOpen ? 'py-2 px-2.5 sm:px-4' : 'pt-[max(0.75rem,calc(env(safe-area-inset-top,0px)+0.75rem))] pb-3 px-2.5 sm:p-4'} text-white flex justify-between items-center relative z-50 flex-shrink-0 transition-all duration-150 ${isIncognito ? 'bg-gradient-to-r from-purple-950 via-slate-950 to-purple-950 border-b border-purple-500/40 shadow-xl' : 'bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700'}`}>
                    {/* Decorative elements */}
                    <div className="absolute inset-0 overflow-hidden pointer-events-none">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -translate-y-1/2 translate-x-1/2"></div>
                        <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/5 rounded-full translate-y-1/2 -translate-x-1/2"></div>
                    </div>

                    <div className="flex items-center gap-2.5 sm:gap-3 relative z-10 cursor-pointer hover:opacity-90 transition-opacity min-w-0 flex-1 pr-2" onClick={handleViewProfile}>
                        <div className="relative flex-shrink-0">
                            {(() => {
                                const partnerStories: any[] = (partnerInfo as any).stories || (partner as any).stories || [];
                                const activePartnerStories = filterActive24hStories(partnerStories);
                                const hasPartnerStories = activePartnerStories.length > 0;
                                const currentUserId = user?.id || user?.userId;
                                const isPartnerStoriesViewed = hasPartnerStories && activePartnerStories.every((s: any) => s.views?.some((v: any) => (v.userId || v.user_id) === currentUserId));

                                return (
                                    <div className={
                                        hasPartnerStories
                                            ? isPartnerStoriesViewed
                                                ? `${isKeyboardOpen ? 'w-8 h-8' : 'w-10 h-10 sm:w-12 sm:h-12'} rounded-full p-[2px] bg-slate-300 dark:bg-slate-700 transition-all`
                                                : `${isKeyboardOpen ? 'w-8 h-8' : 'w-10 h-10 sm:w-12 sm:h-12'} rounded-full p-[2px] bg-gradient-to-tr from-amber-400 via-orange-500 to-rose-500 shadow-md shadow-orange-500/30 animate-pulse transition-all`
                                            : `${isKeyboardOpen ? 'w-8 h-8' : 'w-10 h-10 sm:w-12 sm:h-12'} rounded-full p-[2px] bg-gradient-to-tr from-pink-500 to-yellow-500 transition-all`
                                    }>
                                        <div className="w-full h-full rounded-full p-[1.5px] bg-white dark:bg-gray-800">
                                            <img src={partnerInfo.photoUrl} className="w-full h-full rounded-full object-cover shrink-0" onError={(e) => {
                                                const target = e.target as HTMLImageElement;
                                                target.onerror = () => { target.onerror = null; target.src = '/avatar-fallback.svg'; };
                                                target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(partnerInfo.name || 'User')}`;
                                            }} />
                                        </div>
                                    </div>
                                );
                            })()}
                            {(() => {
                                const partnerActualId = partnerInfo?.id || partner?.id || (partner as any)?.userId || (partner as any)?.user_id;
                                const isPartnerOnline = Array.isArray(onlineUsers) && partnerActualId
                                    ? onlineUsers.includes(partnerActualId)
                                    : Boolean((partnerInfo as any)?.isOnline || (partner as any)?.isOnline);
                                return (
                                    <div className={`absolute bottom-0 right-0 w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full border-2 border-white shadow-lg ${isPartnerOnline ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`}></div>
                                );
                            })()}
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className={`font-extrabold ${isKeyboardOpen ? 'text-sm sm:text-base' : 'text-base sm:text-lg'} leading-tight truncate text-white drop-shadow-sm transition-all`}>{partnerInfo.name}</h3>
                            <div className="text-[11px] sm:text-xs text-white/80 flex items-center gap-1.5 flex-wrap">
                                {(() => {
                                    const partnerActualId = partnerInfo?.id || partner?.id || (partner as any)?.userId || (partner as any)?.user_id;
                                    const isPartnerOnline = Array.isArray(onlineUsers) && partnerActualId
                                        ? onlineUsers.includes(partnerActualId)
                                        : Boolean((partnerInfo as any)?.isOnline || (partner as any)?.isOnline);
                                    return isPartnerOnline ? (
                                        <>
                                            <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse flex-shrink-0"></span>
                                            <span className="truncate">Online now</span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="w-1.5 h-1.5 bg-gray-300 rounded-full flex-shrink-0"></span>
                                            <span className="truncate">Offline</span>
                                        </>
                                    );
                                })()}
                                {isIncognito && (
                                    <span className="px-2 py-0.5 rounded-full bg-purple-500/30 text-purple-200 text-[10px] font-extrabold border border-purple-400/50 flex items-center gap-1 animate-pulse shrink-0">
                                        <Clock size={10} /> Disappearing (24h)
                                    </span>
                                )}
                                {isMuted && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 text-[10px] font-semibold border border-amber-400/40 flex items-center gap-1 shrink-0" title="Notifications are muted for this chat">
                                        <BellOff size={10} /> Muted
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex gap-0.5 sm:gap-1.5 relative z-10 flex-shrink-0 items-center">
                        <button
                            onClick={() => {
                                if (onAudioCall) onAudioCall();
                                else startCall(partner, 'audio', connectionId);
                            }}
                            className="p-1.5 sm:p-2 text-white/90 hover:text-white hover:bg-white/10 rounded-xl transition-all"
                            title="Audio Call"
                        >
                            <Phone size={18} />
                        </button>
                        <button
                            onClick={() => {
                                if (onVideoCall) onVideoCall();
                                else startCall(partner, 'video', connectionId);
                            }}
                            className="p-1.5 sm:p-2 text-white/90 hover:text-white hover:bg-white/10 rounded-xl transition-all"
                            title="Video Call"
                        >
                            <Video size={18} />
                        </button>
                        <button
                            onClick={() => setShowJukebox(true)}
                            className="hidden sm:inline-flex p-1.5 sm:p-2 text-pink-200 dark:text-pink-300 hover:text-white hover:bg-pink-500/20 rounded-xl transition-all relative group"
                            title="Music & Video Vibe Jukebox"
                        >
                            <Headphones size={18} className="animate-pulse" />
                        </button>
                        <button
                            onClick={() => {
                                const nextState = !isIncognito;
                                setIsIncognito(nextState);
                                if (!nextState) {
                                    toast.info("⏳ Disappearing Chat turned OFF.");
                                } else {
                                    toast.success("⏳ Disappearing Chat turned ON! Messages will disappear after 24 hours.");
                                }
                                if (socket && partner?.id) {
                                    const myId = user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : null);
                                    socket.emit("disappearing_toggle", { to: partner.id, from: myId, enabled: nextState });
                                    socket.emit("incognito_toggle", { to: partner.id, from: myId, enabled: nextState });
                                }
                            }}
                            className={`hidden sm:inline-flex p-1.5 sm:p-2 rounded-xl transition-all relative group ${isIncognito ? 'bg-purple-600 text-white shadow-lg animate-pulse' : 'text-purple-200 hover:text-white hover:bg-purple-500/20'}`}
                            title={isIncognito ? "Disappearing Chat Active (Messages vanish after 24 hours)" : "Turn on Disappearing Chat (Messages vanish after 24 hours)"}
                        >
                            <Clock size={18} />
                        </button>
                        <div className="relative" ref={headerMenuRef}>
                            <button
                                onClick={() => setShowHeaderMenu(prev => !prev)}
                                className="p-1.5 sm:p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-all"
                                title="More Options"
                            >
                                <MoreVertical size={18} />
                            </button>

                            {showHeaderMenu && (
                                <div
                                    style={isMobile && viewportHeight > 0 ? { maxHeight: `${Math.max(180, viewportHeight - 96)}px` } : undefined}
                                    className="absolute right-0 top-full mt-2 w-52 max-h-[calc(100dvh-120px)] overflow-y-auto bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-[3000] animate-in slide-in-from-top-2 duration-200"
                                >
                                    <button
                                        onClick={() => {
                                            setShowJukebox(true);
                                            setShowHeaderMenu(false);
                                        }}
                                        className="sm:hidden w-full text-left px-4 py-2.5 text-sm text-pink-600 dark:text-pink-400 hover:bg-pink-50 dark:hover:bg-pink-900/30 flex items-center gap-3 transition-colors font-semibold"
                                    >
                                        <Headphones size={18} className="text-pink-500" />
                                        Music & Video Jukebox
                                    </button>
                                    <button
                                        onClick={() => {
                                            const nextState = !isIncognito;
                                            setIsIncognito(nextState);
                                            setShowHeaderMenu(false);
                                            if (!nextState) {
                                                toast.info("⏳ Disappearing Chat turned OFF.");
                                            } else {
                                                toast.success("⏳ Disappearing Chat turned ON! Messages will disappear after 24 hours.");
                                            }
                                            if (socket && partner?.id) {
                                                const myId = user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : null);
                                                socket.emit("disappearing_toggle", { to: partner.id, from: myId, enabled: nextState });
                                                socket.emit("incognito_toggle", { to: partner.id, from: myId, enabled: nextState });
                                            }
                                        }}
                                        className="sm:hidden w-full text-left px-4 py-2.5 text-sm text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/30 flex items-center gap-3 transition-colors font-semibold"
                                    >
                                        <Clock size={18} className="text-purple-500" />
                                        {isIncognito ? 'Turn Off 24h Messages' : 'Disappearing Chat (24h)'}
                                    </button>
                                    <button
                                        onClick={() => {
                                            setGameMode('snakes');
                                            setShowGame(true);
                                            setShowHeaderMenu(false);
                                            if (socket && partner?.id) {
                                                socket.emit("game_invite", { to: partner.id, senderName: user?.full_name || 'Your Match', gameType: 'snakes' });
                                            }
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-sm text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 flex items-center gap-3 transition-colors font-semibold"
                                    >
                                        <Gamepad2 size={18} className="text-emerald-500" />
                                        Snakes & Ladders Arena
                                    </button>
                                    <button
                                        onClick={() => {
                                            setGameMode('quiz');
                                            setShowGame(true);
                                            setShowHeaderMenu(false);
                                            if (socket && partner?.id) {
                                                socket.emit("game_invite", { to: partner.id, senderName: user?.full_name || 'Your Match', gameType: 'quiz' });
                                            }
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-sm text-pink-600 dark:text-pink-400 hover:bg-pink-50 dark:hover:bg-pink-900/30 flex items-center gap-3 transition-colors font-semibold"
                                    >
                                        <HelpCircle size={18} className="text-pink-500" />
                                        Couple Compatibility Quiz
                                    </button>
                                    <button
                                        onClick={() => {
                                            setGameMode('scenario');
                                            setShowGame(true);
                                            setShowHeaderMenu(false);
                                            if (socket && partner?.id) {
                                                socket.emit("game_invite", { to: partner.id, senderName: user?.full_name || 'Your Match', gameType: 'scenario' });
                                            }
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-sm text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/30 flex items-center gap-3 transition-colors font-semibold"
                                    >
                                        <Sparkles size={18} className="text-amber-500" />
                                        AI Relationship Scenario
                                    </button>
                                    <button
                                        onClick={() => {
                                            setShowHeaderMenu(false);
                                            setIsSearchingChat(true);
                                        }}
                                        className="w-full text-left px-4 py-3 text-sm text-gray-700 dark:text-gray-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 flex items-center gap-3 transition-colors font-medium"
                                    >
                                        <Search size={16} className="text-indigo-500" />
                                        Search in Conversation
                                    </button>
                                    <button
                                        onClick={async () => { 
                                            setShowHeaderMenu(false); 
                                            if (await verifySafetyContact()) {
                                                setShowDateModal(true); 
                                            }
                                        }}
                                        className="w-full text-left px-4 py-3 text-sm text-gray-700 dark:text-gray-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 flex items-center gap-3 transition-colors"
                                    >
                                        <CalendarClock size={16} className="text-indigo-500" />
                                        Schedule Date
                                    </button>
                                    <button
                                        onClick={() => { setShowGiftModal(true); setShowHeaderMenu(false); }}
                                        className="w-full text-left px-4 py-3 text-sm text-gray-700 dark:text-gray-200 hover:bg-pink-50 dark:hover:bg-pink-900/30 flex items-center gap-3 transition-colors"
                                    >
                                        <Gift size={16} className="text-pink-500" />
                                        Send Gift
                                    </button>
                                    <button
                                        onClick={() => {
                                            handleToggleMute();
                                            setShowHeaderMenu(false);
                                        }}
                                        className="w-full text-left px-4 py-3 text-sm text-gray-700 dark:text-gray-200 hover:bg-amber-50 dark:hover:bg-amber-900/30 flex items-center gap-3 transition-colors font-medium"
                                    >
                                        {isMuted ? (
                                            <>
                                                <Bell size={16} className="text-amber-500" />
                                                Unmute Notifications
                                            </>
                                        ) : (
                                            <>
                                                <BellOff size={16} className="text-gray-500" />
                                                Mute Notifications
                                            </>
                                        )}
                                    </button>
                                    <button
                                        onClick={() => { setShowClearChatModal(true); setShowHeaderMenu(false); }}
                                        className="w-full text-left px-4 py-3 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 flex items-center gap-3 transition-colors"
                                    >
                                        <Trash2 size={16} />
                                        Clear Chat
                                    </button>
                                    <button
                                        onClick={() => handleOpenBlockModal()}
                                        className="w-full text-left px-4 py-3 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 flex items-center gap-3 transition-colors font-medium border-t border-gray-100 dark:border-gray-700/60"
                                    >
                                        <Ban size={16} className="text-red-500" />
                                        Block & Report User
                                    </button>
                                </div>
                            )}
                        </div>

                        <button onClick={onClose} aria-label="Close" data-chat-close="true" title="Close" className="p-1.5 sm:p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-all">
                            <X size={19} />
                        </button>
                    </div>
                </div>
            )}

            {/* Disappearing Chat Active Banner */}
            {isIncognito && (
                <div className="bg-gradient-to-r from-purple-950 via-slate-950 to-purple-950 text-purple-200 py-2 px-3 text-center border-b border-purple-500/40 flex items-center justify-center space-x-2 shadow-md flex-shrink-0 animate-in fade-in duration-300">
                    <Clock size={15} className="text-purple-400 animate-pulse shrink-0" />
                    <span className="text-[11px] sm:text-xs font-bold leading-snug text-center">
                        ⏳ Disappearing Chat Active — All new messages will disappear after 24 hours
                    </span>
                </div>
            )}

            {/* Real-time Synced Music Player Bar */}
            {activeSyncedTrack && (
                <div className="bg-gradient-to-r from-purple-900/95 via-pink-900/90 to-indigo-900/95 text-white px-4 py-2.5 flex items-center justify-between border-b border-purple-500/30 shadow-lg z-30 flex-shrink-0 animate-in slide-in-from-top-2 duration-200">
                    <div className="flex items-center space-x-3 min-w-0 flex-1 pr-2">
                        <div className="relative flex-shrink-0">
                            <img
                                src={activeSyncedTrack.coverUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400'}
                                alt={activeSyncedTrack.title}
                                className={`w-10 h-10 rounded-xl object-cover shadow border border-purple-400/40 ${activeSyncedTrack.isPlaying ? 'animate-spin' : ''}`}
                                style={{ animationDuration: '10s' }}
                            />
                            {activeSyncedTrack.isPlaying && (
                                <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-emerald-500 border-2 border-slate-900 rounded-full"></span>
                            )}
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                                <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-purple-500/40 text-purple-200">
                                    🎧 Listening Together
                                </span>
                            </div>
                            <p className="font-bold text-xs truncate w-full">{activeSyncedTrack.title}</p>
                            <p className="text-[10px] text-purple-200/80 truncate w-full">{activeSyncedTrack.artist}</p>
                        </div>
                    </div>

                    <div className="flex items-center space-x-2 flex-shrink-0">
                        <button
                            type="button"
                            onClick={toggleActiveSyncedTrack}
                            className="p-2 rounded-full bg-white/20 hover:bg-white/30 text-white transition-all active:scale-95 cursor-pointer"
                            title={activeSyncedTrack.isPlaying ? "Pause" : "Play"}
                        >
                            {activeSyncedTrack.isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
                        </button>
                        <button
                            type="button"
                            onClick={stopActiveSyncedTrack}
                            className="p-2 rounded-full bg-white/10 hover:bg-rose-600/80 text-white/80 hover:text-white transition-all active:scale-95 cursor-pointer"
                            title="Stop & Dismiss"
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>
            )}

            {/* In-Chat Search Bar */}
            {isSearchingChat && (
                <div className="bg-slate-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-3 py-2 flex items-center gap-2 z-40 animate-in slide-in-from-top-2">
                    <Search size={15} className="text-gray-400 shrink-0" />
                    <input
                        type="text"
                        autoFocus
                        enterKeyHint="search"
                        autoComplete="off"
                        value={chatSearchQuery}
                        onChange={(e) => setChatSearchQuery(e.target.value)}
                        placeholder="Search conversation..."
                        className="flex-1 bg-white dark:bg-gray-900 text-base sm:text-xs px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                    {chatSearchQuery && (
                        <span className="text-[10px] text-gray-400 font-bold shrink-0">
                            {searchMatchingMsgIds.length > 0 ? `${currentSearchIndex + 1} of ${searchMatchingMsgIds.length}` : 'No matches'}
                        </span>
                    )}
                    {searchMatchingMsgIds.length > 1 && (
                        <div className="flex items-center gap-1 shrink-0">
                            <button
                                type="button"
                                onClick={handlePrevSearchMatch}
                                className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 cursor-pointer"
                                title="Previous match"
                            >
                                <ChevronUp size={14} />
                            </button>
                            <button
                                type="button"
                                onClick={handleNextSearchMatch}
                                className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 cursor-pointer"
                                title="Next match"
                            >
                                <ChevronDown size={14} />
                            </button>
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            setIsSearchingChat(false);
                            setChatSearchQuery('');
                        }}
                        className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg cursor-pointer"
                        title="Close Search"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}

            {/* Messages - Premium Design */}
            <div className="relative flex-1 min-h-0 flex flex-col">
            <div className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 space-y-3 transition-colors duration-300 ${
                isKeyboardOpen ? 'pb-3' : 'pb-6 sm:pb-12'
            } ${isIncognito ? 'bg-slate-950 text-purple-100' : 'bg-gradient-to-b from-slate-50 to-gray-50 dark:from-gray-950 dark:to-gray-900'}`} ref={scrollRef}>
                {loadingHistory && messages.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-20 space-y-3">
                        <RotateCw size={22} className="animate-spin text-purple-500/70" />
                        <p className="text-xs text-gray-400 font-medium">Loading conversation...</p>
                    </div>
                )}
                {!loadingHistory && messages.length === 0 && (
                    <div className="text-center py-10 px-4 max-w-sm mx-auto space-y-4">
                        <div className="w-16 h-16 bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-indigo-900/60 dark:to-purple-900/60 rounded-full flex items-center justify-center mx-auto shadow-md">
                            <span className="text-3xl">👋</span>
                        </div>
                        <div>
                            <p className="text-gray-800 dark:text-gray-100 font-bold text-base">Say hello to {partnerInfo.name}!</p>
                            <p className="text-gray-400 dark:text-gray-500 text-xs mt-1">Tap a quick starter below to break the ice:</p>
                        </div>

                        {/* 1-Click Interactive Starters */}
                        <div className="flex flex-col gap-2 pt-1 text-left">
                            <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                                    <Sparkles size={13} className="text-purple-500" />
                                    AI Starters for {partnerInfo.name.split(' ')[0]}
                                </span>
                                <button 
                                    type="button"
                                    onClick={handleIcebreaker} 
                                    disabled={loadingAi} 
                                    className="text-[10px] text-gray-400 hover:text-indigo-500 transition-colors flex items-center gap-1 cursor-pointer font-medium"
                                >
                                    <RotateCw size={10} className={loadingAi ? 'animate-spin' : ''} />
                                    <span>{loadingAi ? 'Thinking...' : 'Refresh'}</span>
                                </button>
                            </div>

                            {(aiSuggestions.length > 0 ? aiSuggestions : [
                                `👋 Hi ${(partnerInfo.name || 'there').split(' ')[0]}! Loved your profile, let's connect!`,
                                `✨ Hey! How has your week been going?`,
                                `☕ Would love to connect and get to know you!`,
                                `🌟 Great to match! What kind of partner are you looking for?`
                            ]).map((starter, sIdx) => (
                                <button
                                    key={sIdx}
                                    type="button"
                                    onClick={() => handleSend(undefined, starter)}
                                    className="w-full text-left px-3.5 py-2.5 rounded-2xl bg-white dark:bg-gray-800/90 hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-gray-200 dark:border-gray-700 hover:border-purple-300 dark:hover:border-purple-600/50 text-xs font-semibold text-gray-800 dark:text-gray-200 shadow-sm transition-all hover:scale-[1.01] active:scale-95 flex items-center justify-between group cursor-pointer"
                                >
                                    <span className="line-clamp-2">{starter}</span>
                                    <span className="text-purple-500 opacity-0 group-hover:opacity-100 transition-opacity ml-2 shrink-0">Send ➔</span>
                                </button>
                            ))}

                            <button
                                type="button"
                                onClick={() => setShowGame(true)}
                                className="w-full text-center px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-purple-600/10 via-pink-600/10 to-indigo-600/10 hover:from-purple-600/20 hover:to-pink-600/20 border border-purple-300/40 dark:border-purple-600/40 text-xs font-bold text-purple-700 dark:text-purple-300 shadow-sm transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                                <span>🎲</span>
                                <span>Play Quick 20 Questions Game to Break the Ice</span>
                            </button>
                        </div>
                    </div>
                )}
                {messages.map((msg, idx) => {
                    // Safe sender determination: Since it's a 1-on-1 chat, if they aren't the partner, they are me.
                    // This completely avoids mobile Capacitor / Safari localStorage sync bugs.
                    const isMe = msg.senderId !== partner.id;
                    const isIncogMsg = Boolean(msg.isIncognito || msg.is_incognito || msg.isDisappearing || (typeof msg.text === 'string' && (msg.text.startsWith('[INCOGNITO]') || msg.text.startsWith('[DISAPPEARING]'))));
                    let cleanMsgText = typeof msg.text === 'string' ? msg.text : '';
                    if (cleanMsgText.startsWith('[INCOGNITO]')) cleanMsgText = cleanMsgText.replace('[INCOGNITO]', '');
                    if (cleanMsgText.startsWith('[DISAPPEARING]')) cleanMsgText = cleanMsgText.replace('[DISAPPEARING]', '');
                    const msgExpireTime = msg.expiresAt || (msg.timestamp ? new Date(msg.timestamp).getTime() + 24 * 60 * 60 * 1000 : 0);
                    const remainingSecs = Math.max(0, Math.ceil((msgExpireTime - nowTime) / 1000));
                    const formatRemainingTime = (secs: number) => {
                        if (secs <= 0) return '0s';
                        const h = Math.floor(secs / 3600);
                        const m = Math.floor((secs % 3600) / 60);
                        const s = secs % 60;
                        if (h > 0) return `${h}h ${m}m`;
                        if (m > 0) return `${m}m ${s}s`;
                        return `${s}s`;
                    };

                    const msgDate = msg.timestamp ? new Date(msg.timestamp) : new Date();

                    // Grouping Logic: Check if this message is on a different day than the previous one
                    let showDateHeader = false;
                    let dateHeaderText = "";
                    if (idx === 0) {
                        showDateHeader = true;
                    } else if (messages[idx - 1].timestamp) {
                        const prevDate = new Date(messages[idx - 1].timestamp);
                        if (prevDate.toDateString() !== msgDate.toDateString()) {
                            showDateHeader = true;
                        }
                    }

                    if (showDateHeader) {
                        const today = new Date();
                        const yesterday = new Date(today);
                        yesterday.setDate(yesterday.getDate() - 1);

                        if (msgDate.toDateString() === today.toDateString()) {
                            dateHeaderText = "Today";
                        } else if (msgDate.toDateString() === yesterday.toDateString()) {
                            dateHeaderText = "Yesterday";
                        } else {
                            dateHeaderText = msgDate.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
                        }
                    }

                    const isSwipingThisMsg = swipeReplyState !== null && swipeReplyState.msgId === msg.id;
                    const swipeOffset = isSwipingThisMsg ? swipeReplyState.offsetX : 0;

                    return (
                        <div key={msg.id || `msg-${idx}`} className="flex flex-col">
                            {showDateHeader && (
                                <div className="flex justify-center my-4">
                                    <span className="text-xs font-semibold bg-gray-200/50 dark:bg-gray-800/50 text-gray-500 dark:text-gray-400 px-3 py-1 rounded-full shadow-sm backdrop-blur-sm">
                                        {dateHeaderText}
                                    </span>
                                </div>
                            )}
                            <div className={`flex ${isMe ? 'justify-end' : 'justify-start'} ${msg.id?.toString().startsWith('temp-') ? 'animate-in fade-in slide-in-from-bottom-2 duration-200' : ''} ${activeMsgId === msg.id ? 'mb-9 sm:mb-1' : 'mb-1'} group/row items-end gap-1 relative`}>
                                {swipeOffset > 16 && (
                                    <div
                                        className="sm:hidden absolute left-1 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shadow-sm pointer-events-none transition-transform"
                                        style={{
                                            opacity: Math.min(1, swipeOffset / 48),
                                            transform: `translateY(-50%) scale(${Math.min(1, 0.7 + swipeOffset / 120)})`
                                        }}
                                    >
                                        <Reply size={14} />
                                    </div>
                                )}
                                {!isMe && (
                                    <img src={partnerInfo.photoUrl} className="w-8 h-8 rounded-full mr-1 self-end mb-1 shadow-sm flex-shrink-0" alt="" onError={(e) => {
                                        const target = e.target as HTMLImageElement;
                                        target.onerror = () => { target.onerror = null; target.src = '/avatar-fallback.svg'; };
                                        target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(partnerInfo.name || 'User')}`;
                                    }} />
                                )}

                                {/* For "my" messages: action buttons go LEFT of bubble */}
                                {isMe && msg.id && !msg.id.toString().startsWith('temp-') && (
                                    <div className={`message-row-actions hidden sm:flex items-center gap-0.5 mb-1 transition-opacity duration-150 select-none ${activeMsgId === msg.id ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none md:group-hover/row:opacity-100 md:group-hover/row:pointer-events-auto'}`}>
                                        <button
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleInitiateReply(msg, 'You');
                                            }}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors cursor-pointer"
                                            title="Reply"
                                        >
                                            <Reply size={14} />
                                        </button>
                                        <button
                                            onClick={(e) => handleCopyMessage(cleanMsgText, e)}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors cursor-pointer"
                                            title="Copy Text"
                                        >
                                            <Copy size={14} />
                                        </button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setEmojiPickerMsgId(emojiPickerMsgId === msg.id ? null : msg.id); }}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors text-sm cursor-pointer"
                                            title="React"
                                        >😊</button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setDeleteMenuMsgId(deleteMenuMsgId === msg.id ? null : msg.id); }}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer"
                                            title="Delete"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                )}

                                <div className={`flex flex-col relative ${cleanMsgText.startsWith('[MUSIC_SHARE:') ? 'w-[85%] sm:w-auto max-w-[320px] sm:max-w-[340px]' : 'max-w-[75%]'} ${isMe ? 'items-end' : 'items-start'} ${activeMsgId === msg.id || emojiPickerMsgId === msg.id ? 'z-30' : 'z-0'}`}>
                                    {/* Emoji picker popup */}
                                    {emojiPickerMsgId === msg.id && (
                                        <div
                                            className={`emoji-picker-container absolute ${isMe ? 'right-0' : 'left-0'} -top-12 z-50 flex gap-1 max-w-[calc(100vw-24px)] overflow-x-auto no-scrollbar bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl px-2 py-1.5 shadow-xl animate-in zoom-in-95 duration-150`}
                                        >
                                            {QUICK_EMOJIS.map(e => (
                                                <button
                                                    key={e}
                                                    onClick={() => handleReact(msg.id, e)}
                                                    className={`text-lg hover:scale-125 transition-transform p-0.5 rounded-lg ${
                                                        (msg.reactions || {})[user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : '') || ''] === e
                                                            ? 'bg-indigo-100 dark:bg-indigo-900'
                                                            : 'hover:bg-gray-100 dark:hover:bg-gray-700'
                                                    }`}
                                                    title={e}
                                                >{e}</button>
                                            ))}
                                        </div>
                                    )}

                                    {/* Message bubble */}
                                    <div
                                        data-msg-id={msg.id}
                                        onClick={() => msg.id && setActiveMsgId(activeMsgId === msg.id ? null : msg.id)}
                                        onDoubleClick={() => msg.id && !msg.id.toString().startsWith('temp-') && setEmojiPickerMsgId(msg.id)}
                                        onTouchStart={(e) => {
                                            if (!msg.id || msg.id.toString().startsWith('temp-')) return;
                                            const touch = e.touches[0];
                                            if (touch) {
                                                swipeStartRef.current = { x: touch.clientX, y: touch.clientY, msgId: msg.id };
                                            }
                                            longPressTimerRef.current = setTimeout(() => {
                                                setActiveMsgId(msg.id);
                                                setEmojiPickerMsgId(msg.id);
                                                if (typeof window !== 'undefined' && 'vibrate' in navigator) {
                                                    try { navigator.vibrate(40); } catch(err) {}
                                                }
                                            }, 380);
                                        }}
                                        onTouchEnd={() => {
                                            if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                                            if (swipeOffset >= 48) {
                                                if (typeof window !== 'undefined' && 'vibrate' in navigator) {
                                                    try { navigator.vibrate(25); } catch (_) {}
                                                }
                                                handleInitiateReply(msg, isMe ? 'You' : partnerInfo.name);
                                            }
                                            swipeStartRef.current = null;
                                            setSwipeReplyState(null);
                                        }}
                                        onTouchMove={(e) => {
                                            const start = swipeStartRef.current;
                                            const touch = e.touches[0];
                                            if (!start || !touch || start.msgId !== msg.id) return;
                                            const dx = touch.clientX - start.x;
                                            const dy = touch.clientY - start.y;
                                            if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
                                                if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                                            }
                                            if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                                                setSwipeReplyState({ msgId: msg.id, offsetX: Math.min(dx, 64) });
                                            } else if (isSwipingThisMsg) {
                                                setSwipeReplyState(null);
                                            }
                                        }}
                                        style={swipeOffset > 0 ? { transform: `translateX(${swipeOffset}px)` } : undefined}
                                        className={`relative w-fit text-sm shadow-sm transition-colors duration-150 cursor-pointer select-none ${highlightedMsgId === msg.id ? 'ring-2 ring-amber-400 ring-offset-1 msg-highlight-blink' : ''} ${cleanMsgText.startsWith('[STICKER]')
                                        ? 'bg-transparent shadow-none p-0 max-w-[50%]'
                                        : cleanMsgText.startsWith('[MUSIC_SHARE:')
                                        ? 'bg-transparent shadow-none p-0 w-full'
                                        : (isIncogMsg
                                            ? 'px-4 py-3 bg-gradient-to-r from-purple-950/90 to-slate-900 border border-purple-500/50 text-purple-100 rounded-2xl shadow-[0_0_15px_rgba(168,85,247,0.25)] whitespace-pre-wrap break-words'
                                            : (isMe ? 'px-4 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-2xl rounded-br-md whitespace-pre-wrap break-words' : 'px-4 py-3 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-100 dark:border-gray-700 rounded-2xl rounded-bl-md whitespace-pre-wrap break-words'))
                                        }`}>
                                        {/* Disappearing 24h Countdown Banner */}
                                        {isIncogMsg && (
                                            <div className="flex items-center gap-1.5 px-2.5 py-1 mb-2 rounded-xl bg-purple-900/60 border border-purple-400/40 text-purple-200 text-[10px] font-extrabold shadow-inner w-fit select-none">
                                                <Clock size={12} className="text-purple-400 animate-pulse shrink-0" />
                                                <span>Disappears in {formatRemainingTime(remainingSecs)} ⏳</span>
                                            </div>
                                        )}
                                        {/* Reply preview inside bubble — polished UI, clickable to scroll to original */}
                                        {(() => {
                                            const replyMsg = msg.replyTo || msg.replyToPreview || (msg.replyToId ? messages.find(m => m.id === msg.replyToId) : null);
                                            if (!replyMsg) return null;
                                            const targetId = replyMsg.id || msg.replyToId;
                                            const rName = replyMsg.senderName || (replyMsg.senderId === 'me' || replyMsg.senderId === user?.id ? 'You' : partnerInfo.name);
                                            const rText = formatChatMessagePreview(replyMsg.text);
                                            return (
                                                <div
                                                    className={`mb-2 rounded-xl overflow-hidden border-l-[3px] cursor-pointer hover:opacity-80 active:scale-95 transition-all ${
                                                        isMe
                                                            ? 'bg-white/15 border-white/80'
                                                            : 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-500'
                                                    }`}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (targetId) scrollToMessage(targetId);
                                                    }}
                                                    title="Jump to original message"
                                                >
                                                    <div className="px-2.5 py-1.5">
                                                        <p className={`text-[11px] font-semibold mb-0.5 ${
                                                            isMe ? 'text-white/90' : 'text-indigo-600 dark:text-indigo-400'
                                                        }`}>{rName}</p>
                                                        <p className={`text-[11px] truncate max-w-full ${
                                                            isMe ? 'text-white/70' : 'text-gray-500 dark:text-gray-400'
                                                        }`}>{rText}</p>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                        {cleanMsgText.includes('[INSTANT:') ? (() => {
                                            const rawPayload = cleanMsgText.split('[INSTANT:')[1].split(']')[0];
                                            const parts = rawPayload.split(':');
                                            const instantId = parts[0];
                                            const initialUrl = parts[1] ? decodeURIComponent(parts[1]) : null;
                                            return (
                                                <div className="p-3 bg-slate-950 text-white rounded-2xl border border-amber-500/40 shadow-lg flex flex-col space-y-2 min-w-[165px] w-full max-w-[240px] sm:min-w-[200px]">
                                                    <div className="flex items-center space-x-1.5 text-amber-400 font-bold text-[11px]">
                                                        <Zap className="w-3.5 h-3.5 fill-amber-400" />
                                                        <span>INSTANT SNAP • VIEW ONCE</span>
                                                    </div>
                                                    <p className="text-[10px] text-slate-400">This snap disappears once viewed.</p>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setViewingInstantId(instantId);
                                                            setViewingInstantUrl(initialUrl);
                                                            setViewingInstantIsOwn(isMe);
                                                        }}
                                                        className="w-full py-2 px-3 bg-gradient-to-r from-amber-500 via-rose-500 to-pink-500 hover:from-amber-600 hover:to-pink-600 text-slate-950 font-extrabold text-xs rounded-xl shadow-md transition-all active:scale-95 flex items-center justify-center space-x-1.5 cursor-pointer"
                                                    >
                                                        <Zap className="w-3.5 h-3.5 fill-slate-950" />
                                                        <span>Tap to View Snap ⚡</span>
                                                    </button>
                                                </div>
                                            );
                                        })() : cleanMsgText.startsWith('[STICKER]') ? (
                                            <div className="relative group inline-block transition-all duration-300">
                                                <img 
                                                    src={cleanMsgText.replace('[STICKER]', '')} 
                                                    className="w-32 h-32 object-contain drop-shadow-lg select-none transition-all duration-300 transform hover:scale-105 active:scale-95 cursor-pointer" 
                                                    alt="sticker" 
                                                />
                                                <div className="absolute -top-1 -right-1 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-all duration-200 z-10">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleSaveStickerToLibrary(cleanMsgText.replace('[STICKER]', ''), e)}
                                                        className="p-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full transition-all hover:scale-110 active:scale-95 shadow-md flex items-center justify-center cursor-pointer backdrop-blur-md"
                                                        title="Save to My Stickers Library"
                                                    >
                                                        <PlusCircle size={12} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleDownloadWebpChat(cleanMsgText.replace('[STICKER]', ''), e)}
                                                        className="p-1.5 bg-slate-950/80 border border-white/10 hover:bg-slate-900 text-white rounded-full transition-all hover:scale-110 active:scale-95 shadow-md flex items-center justify-center cursor-pointer backdrop-blur-md"
                                                        title="Download WebP File"
                                                    >
                                                        <Download size={12} />
                                                    </button>
                                                </div>
                                            </div>
                                        ) : cleanMsgText.startsWith('[IMAGE]') ? (
                                            <img src={resolveMediaUrl(cleanMsgText.replace('[IMAGE]', ''))} className="w-full max-w-[200px] sm:max-w-[250px] max-h-[300px] rounded-xl object-cover cursor-pointer hover:opacity-90 mt-1" alt="attachment" onClick={() => setFullscreenMedia({ url: resolveMediaUrl(cleanMsgText.replace('[IMAGE]', '')), type: 'image' })} />
                                        ) : cleanMsgText.startsWith('[VIDEO]') ? (
                                            <div className="relative w-full max-w-[220px] sm:max-w-[260px] rounded-xl overflow-hidden mt-1 group bg-black">
                                                <video
                                                    src={resolveMediaUrl(cleanMsgText.replace('[VIDEO]', ''))}
                                                    className="w-full max-h-[260px] object-cover rounded-xl"
                                                    controls
                                                    preload="metadata"
                                                    onClick={(e) => e.stopPropagation()}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setFullscreenMedia({ url: resolveMediaUrl(cleanMsgText.replace('[VIDEO]', '')), type: 'video' });
                                                    }}
                                                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 shadow-md transition-opacity sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
                                                    title="Expand Video"
                                                    aria-label="Expand Video"
                                                >
                                                    <Maximize2 size={14} />
                                                </button>
                                            </div>
                                        ) : cleanMsgText.startsWith('[AUDIO]') ? (
                                            <VoiceNoteWaveformPlayer audioUrl={resolveMediaUrl(cleanMsgText.replace('[AUDIO]', ''))} isMe={isMe} />
                                        ) : cleanMsgText.startsWith('[MUSIC_SHARE:') ? (() => {
                                            let title = 'Music Track';
                                            let artist = 'Artist';
                                            let coverUrl = '';
                                            let audioUrl = '';
                                            let videoUrl = '';

                                            let rawPayload = cleanMsgText.replace(/^\[MUSIC_SHARE:/, '');
                                            if (rawPayload.endsWith(']')) {
                                                rawPayload = rawPayload.slice(0, -1);
                                            }
                                            let parsedObj: any = null;
                                            try {
                                                parsedObj = JSON.parse(rawPayload);
                                            } catch {
                                                try {
                                                    const decodedStr = decodeURIComponent(rawPayload);
                                                    parsedObj = JSON.parse(decodedStr);
                                                } catch {
                                                    const parts = rawPayload.split(':');
                                                    if (parts.length >= 4) {
                                                        title = parts[0] || title;
                                                        artist = parts[1] || artist;
                                                        coverUrl = decodeURIComponent(parts[2] || '');
                                                        audioUrl = decodeURIComponent(parts[3] || '');
                                                        videoUrl = parts[4] ? decodeURIComponent(parts[4]) : '';
                                                    }
                                                }
                                            }

                                            if (parsedObj && typeof parsedObj === 'object') {
                                                title = parsedObj.title || title;
                                                artist = parsedObj.artist || parsedObj.subtitle || artist;
                                                coverUrl = parsedObj.coverUrl || parsedObj.artwork || coverUrl;
                                                audioUrl = parsedObj.audioUrl || parsedObj.url || audioUrl;
                                                videoUrl = parsedObj.videoUrl || videoUrl;
                                            }

                                            return (
                                                <ChatSharedMediaCard
                                                    title={title}
                                                    artist={artist}
                                                    coverUrl={coverUrl}
                                                    audioUrl={audioUrl}
                                                    videoUrl={videoUrl}
                                                    socket={socket}
                                                    partnerId={partner.id}
                                                    onStartSync={(track) => setActiveSyncedTrack(track)}
                                                    currentUser={user}
                                                    partnerName={partner?.name}
                                                    onFullscreen={setFullscreenYoutubeId}
                                                />
                                            );
                                        })() : cleanMsgText.startsWith('[STORY_REPLY:') ? (() => {
                                            const parsed = parseStoryReplyText(cleanMsgText);
                                            if (parsed) {
                                                const { storyUrl, storyType, textsMetadata, cId, cNameEncoded, cPhotoEncoded, replyText } = parsed;
                                                const isVideo = storyType === 'video';
                                                
                                                // Extract story_texts (bracket parameter or url query parameter fallback)
                                                let storyTexts: any[] = [];
                                                if (textsMetadata) {
                                                    try {
                                                        storyTexts = JSON.parse(decodeURIComponent(textsMetadata));
                                                    } catch (e) {
                                                        console.error("Failed to parse story texts from bracket metadata", e);
                                                    }
                                                } else if (storyUrl.includes('story_texts=')) {
                                                    try {
                                                        const parts = storyUrl.split('story_texts=');
                                                        const textsStr = parts[1].split('&')[0];
                                                        storyTexts = JSON.parse(decodeURIComponent(textsStr));
                                                    } catch (err) {}
                                                }

                                                // Determine creator:
                                                let creator: { id: string; name: string; photoUrl: string };
                                                if (cId && (cNameEncoded || cPhotoEncoded)) {
                                                    const nameDecoded = cNameEncoded ? decodeURIComponent(cNameEncoded) : 'User';
                                                    const photoDecoded = cPhotoEncoded ? decodeURIComponent(cPhotoEncoded) : '';
                                                    const myId = user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : null);
                                                    const isMeCreator = cId === 'me' || (!!myId && cId === myId);
                                                    creator = {
                                                        id: isMeCreator ? (myId || 'me') : cId,
                                                        name: isMeCreator 
                                                            ? (user?.name || user?.full_name || nameDecoded) 
                                                            : (cId === partner.id || cId === partnerInfo.id
                                                                ? (partnerInfo.name || (partnerInfo as any).full_name || nameDecoded)
                                                                : nameDecoded),
                                                        photoUrl: photoDecoded || (isMeCreator 
                                                            ? (user?.photoUrl || user?.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(user?.name || 'You')}`)
                                                            : (cId === partner.id || cId === partnerInfo.id
                                                                ? (partnerInfo.photoUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(partnerInfo.name || 'User')}`)
                                                                : `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(nameDecoded)}`))
                                                    };
                                                } else {
                                                    creator = isMe 
                                                        ? { 
                                                            id: partner.id, 
                                                            name: partnerInfo.name || (partnerInfo as any).full_name || 'User', 
                                                            photoUrl: partnerInfo.photoUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(partnerInfo.name || 'User')}` 
                                                          }
                                                        : { 
                                                            id: user?.id || user?.userId || 'me', 
                                                            name: user?.name || user?.full_name || 'You', 
                                                            photoUrl: user?.photoUrl || user?.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(user?.name || 'You')}` 
                                                          };
                                                }

                                                return (
                                                    <div className="flex flex-col gap-2 w-[180px] sm:w-[200px] mt-1 select-none">
                                                        {/* Explicit Story Reply Header Bar */}
                                                        <div className="flex items-center gap-1.5 text-xs font-extrabold pb-1 border-b border-white/20">
                                                            <span className="text-amber-400">📸</span>
                                                            <span>{isMe ? `Replied to ${creator.name}'s story` : `Replied to your story`}</span>
                                                        </div>

                                                        {/* Instagram-style Tall Story Mini Card */}
                                                        <div 
                                                            className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-neutral-900 cursor-pointer shadow-md hover:scale-[1.02] active:scale-[0.98] transition-all group"
                                                            onClick={() => {
                                                                setFullscreenMedia({ 
                                                                    url: storyUrl, 
                                                                    type: isVideo ? 'video' : 'image', 
                                                                    texts: storyTexts,
                                                                    creator: creator
                                                                });
                                                            }}
                                                            title="Click to view fullscreen"
                                                        >
                                                            {/* Story Media */}
                                                            {isVideo ? (
                                                                <video src={storyUrl} className="w-full h-full object-cover" muted playsInline />
                                                            ) : (
                                                                <img src={storyUrl} className="w-full h-full object-cover" alt="story" />
                                                            )}
                                                            
                                                            {/* Translucent overlay on hover */}
                                                            <div className="absolute inset-0 bg-black/15 z-0 group-hover:bg-black/25 transition-colors"></div>

                                                            {/* Instagram Story Top Header Overlay */}
                                                            <div className="absolute top-2 left-2 right-2 flex items-center justify-between z-10 pointer-events-none">
                                                                <div className="flex items-center gap-1 bg-black/40 backdrop-blur-md px-1.5 py-0.5 rounded-full border border-white/10 shadow-sm max-w-[90%]">
                                                                    <img 
                                                                        src={creator.photoUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(creator.name)}`} 
                                                                        className="w-3.5 h-3.5 rounded-full object-cover border border-white/20 shrink-0" 
                                                                        alt=""
                                                                        onError={(e) => {
                                                                            const target = e.target as HTMLImageElement;
                                                                            target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(creator.name)}`;
                                                                        }}
                                                                    />
                                                                    <span className="text-[8px] font-bold text-white truncate drop-shadow-md">
                                                                        {creator.name}
                                                                    </span>
                                                                </div>
                                                                <span className="text-[9px] drop-shadow-md z-10 leading-none">
                                                                    {isVideo ? '▶️' : '📸'}
                                                                </span>
                                                            </div>

                                                            {/* Miniature dynamic text overlays scaled perfectly to 48% */}
                                                            {storyTexts && storyTexts.length > 0 && storyTexts.map((t: any, i: number) => (
                                                                <div 
                                                                    key={i} 
                                                                    className="absolute top-1/2 left-1/2 pointer-events-none z-10" 
                                                                    style={{ transform: `translate(-50%, -50%) translate(${t.x * 0.4}px, ${t.y * 0.4}px) scale(0.48)` }}
                                                                >
                                                                    <div 
                                                                        style={{ 
                                                                            color: t.bgStyle === 'highlight' ? (t.color === 'white' ? 'black' : 'white') : t.color,
                                                                            backgroundColor: t.bgStyle === 'highlight' ? t.color : 'transparent',
                                                                            textShadow: t.bgStyle === 'neon' ? `0 0 10px ${t.color}, 0 0 20px ${t.color}` : (t.bgStyle === 'plain' ? '0px 1px 10px rgba(0,0,0,0.8)' : 'none'),
                                                                            fontSize: '0.9rem',
                                                                            fontFamily: t.fontFamily,
                                                                            fontWeight: 'bold',
                                                                            whiteSpace: 'pre-wrap',
                                                                            padding: t.bgStyle === 'highlight' ? '4px 8px' : '0',
                                                                            borderRadius: t.bgStyle === 'highlight' ? '6px' : '0',
                                                                            textAlign: 'center',
                                                                            lineHeight: '1.2'
                                                                        }}
                                                                    >
                                                                        {t.text}
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>

                                                        {/* Interactive Quick Story Emoji Reactions */}
                                                        <div className="flex items-center gap-1.5 mt-2 pt-1.5 border-t border-white/10 overflow-x-auto no-scrollbar">
                                                            {['❤️', '🔥', '😍', '👏', '🎉'].map((emoji) => (
                                                                <button
                                                                    key={emoji}
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleSend(undefined, `${emoji} Reacted to ${creator.name}'s story`);
                                                                        toast.success(`Reacted ${emoji} to story!`);
                                                                    }}
                                                                    className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/30 text-xs transition-transform active:scale-95 shadow-sm"
                                                                    title={`React ${emoji}`}
                                                                >
                                                                    {emoji}
                                                                </button>
                                                            ))}
                                                        </div>

                                                        {/* Reply Message Text underneath Story Card */}
                                                        <p className="text-sm leading-relaxed break-words px-1 font-medium text-inherit">{replyText}</p>
                                                    </div>
                                                );
                                            }
                                             return cleanMsgText;
                                        })() : cleanMsgText.startsWith('[DATE_INVITE:') ? (() => {
                                            const dateId = cleanMsgText.replace('[DATE_INVITE:', '').replace(']', '');
                                            return (
                                                <div className="bg-white/10 dark:bg-black/20 p-3.5 sm:p-4 rounded-xl border border-white/20 dark:border-gray-700 min-w-[165px] w-full max-w-[240px] sm:min-w-[200px] flex flex-col items-center">
                                                    <div className="w-12 h-12 bg-rose-100 dark:bg-rose-900/40 text-rose-500 rounded-full flex items-center justify-center mb-2">
                                                        <CalendarClock size={24} />
                                                    </div>
                                                    <p className="font-bold mb-1">Date Invitation</p>
                                                    <p className="text-xs opacity-80 text-center mb-3">Let's meet up!</p>
                                                    {isMe ? (
                                                        <button 
                                                            onClick={() => handleCancelProposal(dateId)} 
                                                            className="w-full py-1.5 bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold rounded-lg transition-colors"
                                                        >
                                                            Cancel Proposal
                                                        </button>
                                                    ) : (
                                                        <div className="flex gap-2 w-full">
                                                            <button onClick={() => handleDateResponse(dateId, 'declined')} className="flex-1 py-1.5 bg-red-500 hover:bg-red-600 text-white text-xs font-bold rounded-lg transition-colors">Decline</button>
                                                            <button onClick={() => handleDateResponse(dateId, 'accepted')} className="flex-1 py-1.5 bg-green-500 hover:bg-green-600 text-white text-xs font-bold rounded-lg transition-colors">Accept</button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })() : cleanMsgText.startsWith('[DATE_RESPONSE:') ? (() => {
                                            const parts = cleanMsgText.replace('[DATE_RESPONSE:', '').replace(']', '').split(':');
                                            const status = parts[1];
                                            const accepted = status === 'accepted';
                                            const cancelled = status === 'cancelled';
                                            return (
                                                <div className={`p-3 rounded-xl border flex items-center gap-3 ${
                                                    accepted 
                                                        ? 'bg-green-50 dark:bg-green-950/70 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200' 
                                                        : cancelled
                                                        ? 'bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-200'
                                                        : 'bg-red-50 dark:bg-red-950/70 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                                                }`}>
                                                    <div className={`p-2 rounded-full ${
                                                        accepted 
                                                            ? 'bg-green-500' 
                                                            : cancelled
                                                            ? 'bg-gray-400 dark:bg-gray-600'
                                                            : 'bg-red-500'
                                                    } text-white`}>
                                                        {accepted ? <Check size={16} /> : <X size={16} />}
                                                    </div>
                                                    <div>
                                                        <p className="font-bold text-sm">
                                                            {cancelled ? 'Meetup Cancelled' : `Date ${status.charAt(0).toUpperCase() + status.slice(1)}`}
                                                        </p>
                                                        {accepted && <p className="text-xs opacity-80">Safety features are now active for this date.</p>}
                                                        {cancelled && <p className="text-xs opacity-80">This meetup has been cancelled.</p>}
                                                    </div>
                                                </div>
                                            );
                                        })() : (() => {
                                            const ytId = getYoutubeId(cleanMsgText);
                                            if (ytId) {
                                                return (
                                                    <div className="flex flex-col gap-2">
                                                        <p className="whitespace-pre-wrap break-words">{cleanMsgText}</p>
                                                        <YoutubeEmbedCard videoId={ytId} onFullscreen={setFullscreenYoutubeId} />
                                                    </div>
                                                );
                                            }
                                            return cleanMsgText;
                                        })()}
                                        <div className={`text-[10px] mt-1 flex items-center justify-end gap-1 ${cleanMsgText.startsWith('[STICKER]') || cleanMsgText.startsWith('[MUSIC_SHARE:') ? 'text-gray-400 dark:text-gray-500 font-medium drop-shadow-sm px-1' : (isMe ? 'text-white/80' : 'text-gray-400')}`}>
                                            {msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                            {isMe && (
                                                <div className="flex items-center justify-center">
                                                    {msg.status === 'sending' && <Check size={12} className="opacity-50" />}
                                                    {msg.status === 'sent' && <Check size={12} />}
                                                    {msg.status === 'delivered' && <CheckCheck size={12} />}
                                                    {msg.status === 'read' && <CheckCheck size={12} className={cleanMsgText.startsWith('[STICKER]') || cleanMsgText.startsWith('[MUSIC_SHARE:') ? 'text-pink-400' : 'text-blue-300'} />}
                                                    {msg.status === 'failed' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRetry(msg)}
                                                            title="Failed to send. Tap to retry"
                                                            className="flex items-center gap-0.5 text-red-400 hover:text-red-300 cursor-pointer ml-1 select-none"
                                                        >
                                                            <AlertCircle size={11} className="text-red-400 shrink-0" />
                                                            <span className="text-[9px] font-bold underline">Retry</span>
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Reactions strip */}
                                    {msg.reactions && Object.keys(msg.reactions).length > 0 && (() => {
                                        const reactionCounts: Record<string, string[]> = {};
                                        Object.entries(msg.reactions as Record<string, string>).forEach(([uid, emoji]) => {
                                            if (!reactionCounts[emoji]) reactionCounts[emoji] = [];
                                            const currentUserId = user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : null);
                                            reactionCounts[emoji].push(uid === currentUserId ? 'You' : (uid === partner.id ? partner.name : uid.slice(0, 6)));
                                        });
                                        return (
                                            <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                                {Object.entries(reactionCounts).map(([emoji, users]) => (
                                                    <div key={emoji} className="flex items-center gap-1">
                                                        <button
                                                            onClick={() => handleReact(msg.id, emoji)}
                                                            title={users.join(', ')}
                                                            className={`flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs border transition-all hover:scale-105 ${
                                                                (msg.reactions as any)[user?.id || user?.userId || (typeof window !== 'undefined' ? localStorage.getItem('userId') : '') || ''] === emoji
                                                                    ? 'bg-indigo-100 border-indigo-300 dark:bg-indigo-900 dark:border-indigo-700'
                                                                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 shadow-sm'
                                                            }`}
                                                        >
                                                            <span>{emoji}</span>
                                                            {users.length > 1 && <span className="text-gray-600 dark:text-gray-300 font-medium">{users.length}</span>}
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        );
                                    })()}
                                    {/* Mobile-optimized Action Pill Bar - Absolutely positioned so it does NOT shift message row height */}
                                    {activeMsgId === msg.id && (
                                        <div 
                                            onClick={(e) => e.stopPropagation()}
                                            className={`message-action-bar absolute ${isMe ? 'right-0' : 'left-0'} -bottom-8 flex sm:hidden items-center gap-1 max-w-[calc(100vw-24px)] overflow-x-auto no-scrollbar whitespace-nowrap px-2.5 py-1 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border border-gray-200 dark:border-gray-700 rounded-full shadow-lg z-30 select-none animate-in fade-in zoom-in-95 duration-100`}
                                        >
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    handleInitiateReply(msg, isMe ? 'You' : partnerInfo.name);
                                                }}
                                                className="p-1 text-gray-600 dark:text-gray-300 hover:text-indigo-500 rounded-full transition-colors cursor-pointer flex items-center gap-1"
                                                title="Reply"
                                            >
                                                <Reply size={13} />
                                                <span className="text-[10px] font-semibold">Reply</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleCopyMessage(cleanMsgText, e);
                                                    setActiveMsgId(null);
                                                }}
                                                className="p-1 text-gray-600 dark:text-gray-300 hover:text-indigo-500 rounded-full transition-colors cursor-pointer flex items-center gap-1"
                                                title="Copy Text"
                                            >
                                                <Copy size={13} />
                                                <span className="text-[10px] font-semibold">Copy</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => { 
                                                    e.stopPropagation(); 
                                                    setEmojiPickerMsgId(emojiPickerMsgId === msg.id ? null : msg.id); 
                                                }}
                                                className="p-1 text-gray-500 hover:text-amber-500 rounded-full transition-colors text-xs cursor-pointer"
                                                title="React"
                                            >
                                                😊
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => { 
                                                    e.stopPropagation(); 
                                                    setDeleteMenuMsgId(msg.id); 
                                                    setActiveMsgId(null); 
                                                }}
                                                className="p-1 text-red-500 hover:text-red-600 rounded-full transition-colors cursor-pointer flex items-center gap-1"
                                                title="Delete Message"
                                            >
                                                <Trash2 size={13} />
                                                <span className="text-[10px] font-semibold">Delete</span>
                                            </button>
                                            {!isMe && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveMsgId(null);
                                                        handleOpenBlockModal(msg.text);
                                                    }}
                                                    className="p-1 text-gray-400 hover:text-red-500 rounded-full transition-colors cursor-pointer flex items-center gap-1"
                                                    title="Report & Block"
                                                >
                                                    <Flag size={13} />
                                                    <span className="text-[10px] font-semibold text-gray-500">Report</span>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* For partner messages: action buttons go RIGHT of bubble (Reply, React, Delete, Report) */}
                                {!isMe && msg.id && !msg.id.toString().startsWith('temp-') && (
                                    <div className={`message-row-actions hidden sm:flex items-center gap-0.5 mb-1 transition-opacity duration-150 select-none ${activeMsgId === msg.id ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none md:group-hover/row:opacity-100 md:group-hover/row:pointer-events-auto'}`}>
                                        <button
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleInitiateReply(msg, partnerInfo.name);
                                            }}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors cursor-pointer"
                                            title="Reply"
                                        >
                                            <Reply size={14} />
                                        </button>
                                        <button
                                            onClick={(e) => handleCopyMessage(cleanMsgText, e)}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors cursor-pointer"
                                            title="Copy Text"
                                        >
                                            <Copy size={14} />
                                        </button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setEmojiPickerMsgId(emojiPickerMsgId === msg.id ? null : msg.id); }}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors text-sm cursor-pointer"
                                            title="React"
                                        >😊</button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setDeleteMenuMsgId(deleteMenuMsgId === msg.id ? null : msg.id); }}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer"
                                            title="Delete"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleOpenBlockModal(msg.text);
                                            }}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer"
                                            title="Report & Block"
                                        >
                                            <Flag size={14} />
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
                {/* Typing Indicator */}
                {isTyping && (
                    <div className="flex flex-col items-start mb-2">
                        <span className="text-[10px] text-gray-400 ml-11 mb-1">{partnerInfo.name} is typing...</span>
                        <div className="flex justify-start animate-in fade-in duration-300">
                            <img src={partnerInfo.photoUrl} className="w-8 h-8 rounded-full mr-2 self-end mb-1 shadow-sm" alt="" onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.onerror = () => { target.onerror = null; target.src = '/avatar-fallback.svg'; };
                                target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(partnerInfo.name || 'User')}`;
                            }} />
                            <div className="bg-white dark:bg-gray-800 px-4 py-3 rounded-2xl border border-gray-100 dark:border-gray-700 rounded-bl-md shadow-sm">
                                <div className="flex gap-1.5 h-4 items-center">
                                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
            {/* Floating Scroll to Bottom Button (anchored cleanly above reply bar / input bar) */}
            {showScrollBottom && (
                <button
                    type="button"
                    onClick={() => {
                        isUserScrollingRef.current = false;
                        setShowScrollBottom(false);
                        if (scrollRef.current) {
                            scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
                        }
                    }}
                    className="absolute bottom-3 right-4 z-40 h-10 w-10 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-xl hover:scale-110 active:scale-95 transition-all flex items-center justify-center border border-white/30 cursor-pointer"
                    title="Scroll to latest messages"
                    aria-label="Scroll to latest messages"
                >
                    <ChevronDown size={20} />
                </button>
            )}
            </div>

            {/* AI Icebreaker Suggestions (Shown only when explicitly requested in ongoing chat via attachment menu) */}
            {messages.length > 0 && aiSuggestions.length > 0 && (
                <div className="shrink-0 max-h-[28vh] overflow-y-auto p-3 bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-900/40 dark:to-purple-900/40 border-t border-indigo-100 dark:border-indigo-900 animate-in slide-in-from-bottom duration-300">
                    <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                            <Sparkles size={14} className="text-purple-500" />
                            AI Suggestions
                        </p>
                        <button onClick={() => setAiSuggestions([])} className="text-gray-400 hover:text-gray-600 p-1">
                            <X size={14} />
                        </button>
                    </div>
                    <div className="flex flex-col gap-2">
                        {aiSuggestions.map((suggestion, idx) => (
                            <div
                                key={idx}
                                className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-indigo-100 dark:border-indigo-900/50 p-2.5 rounded-xl shadow-xs hover:border-indigo-300 dark:hover:border-indigo-700 transition-all group"
                            >
                                <button
                                    type="button"
                                    onClick={() => {
                                        setInputText(suggestion);
                                        setAiSuggestions([]);
                                    }}
                                    className="flex-1 text-left text-xs text-gray-700 dark:text-gray-200 hover:text-indigo-600 dark:hover:text-indigo-300 cursor-pointer"
                                >
                                    {suggestion}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        handleSend(undefined, suggestion);
                                        setAiSuggestions([]);
                                    }}
                                    className="shrink-0 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
                                    title="Send this icebreaker directly"
                                >
                                    <span>Send</span>
                                    <span>➔</span>
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Reply Preview Bar */}
            {replyTo && (
                <div className="shrink-0 flex items-center justify-between gap-2 w-full px-4 py-2 bg-indigo-50 dark:bg-indigo-900/30 border-t border-indigo-100 dark:border-indigo-800 animate-in fade-in duration-150">
                    <div className="flex-1 min-w-0 border-l-4 border-indigo-500 pl-2">
                        <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400 truncate">{replyTo.senderName}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                            {formatChatMessagePreview(replyTo.text)}
                        </p>
                    </div>
                    <button type="button" onClick={handleCancelReply} className="flex-shrink-0 p-1 text-gray-400 hover:text-gray-600 rounded-full cursor-pointer">
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* Staged Attachment Preview Bar */}
            {stagedPreviewUrl && stagedFile && (
                <div className="shrink-0 flex items-center justify-between gap-3 w-full px-4 py-3 bg-indigo-50/80 dark:bg-indigo-900/20 border-t border-indigo-100 dark:border-indigo-800 animate-in slide-in-from-bottom duration-200">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                        {/* Rounded Visual Thumbnail */}
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-black/10 border border-black/10 shrink-0 shadow-inner flex items-center justify-center">
                            {stagedFile.type.startsWith('video/') ? (
                                <video src={stagedPreviewUrl} className="w-full h-full object-cover" muted />
                            ) : (
                                <img src={stagedPreviewUrl} className="w-full h-full object-cover" alt="Selected attachment preview" />
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400 truncate">Staged Attachment</p>
                            <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">
                                {stagedFile.name} • {Math.round(stagedFile.size / 1024)} KB
                            </p>
                        </div>
                    </div>
                    {/* Actions: Edit, Change & Cancel */}
                    <div className="flex items-center gap-2 shrink-0">
                        {stagedFile.type.startsWith('image/') && (
                            <button 
                                type="button" 
                                onClick={() => {
                                    setRotation(0);
                                    setZoom(1);
                                    setActiveFilter('none');
                                    setShowImageEditor(true);
                                }}
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg border border-indigo-600 transition-all shadow-sm cursor-pointer flex items-center gap-1"
                            >
                                <Sliders size={12} />
                                Edit
                            </button>
                        )}
                        <button 
                            type="button" 
                            onClick={() => fileInputRef.current?.click()}
                            className="px-2.5 py-1 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-xs font-bold rounded-lg border border-gray-200 dark:border-gray-700 transition-all text-gray-600 dark:text-gray-300 shadow-sm cursor-pointer"
                        >
                            Change
                        </button>
                        <button 
                            type="button" 
                            onClick={() => {
                                setStagedFile(null);
                                if (stagedPreviewUrl) {
                                    URL.revokeObjectURL(stagedPreviewUrl);
                                    setStagedPreviewUrl(null);
                                }
                            }} 
                            className="p-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/40 text-red-500 rounded-full transition-all cursor-pointer"
                            title="Remove attachment"
                        >
                            <X size={14} strokeWidth={2.5} />
                        </button>
                    </div>
                </div>
            )}

            {/* Upload Progress Bar */}
            {uploadProgress !== null && (
                <div className="shrink-0 px-4 py-2 bg-indigo-50/50 dark:bg-indigo-950/20 border-t border-indigo-100 dark:border-indigo-900 flex items-center justify-between gap-3 animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                        </span>
                        Uploading attachment...
                    </div>
                    <div className="flex-1 max-w-[200px] h-1.5 bg-gray-200 dark:bg-gray-800 rounded-full overflow-hidden">
                        <div 
                            className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                            style={{ width: `${uploadProgress}%` }}
                        />
                    </div>
                    <span className="text-[10px] font-mono font-bold text-gray-500 dark:text-gray-400">
                        {uploadProgress}%
                    </span>
                </div>
            )}

            {/* Premium Message Input */}
            <form
                ref={formRef}
                onSubmit={e => {
                    e.preventDefault();
                    if (isUploadingMedia || isSendingMediaRef.current) return;
                    handleSend(e);
                }}
                className={`shrink-0 z-20 p-2 sm:p-4 border-t border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 flex gap-1.5 sm:gap-2 items-end relative transition-all duration-150 ${
                    isKeyboardOpen ? 'pb-2 sm:pb-3' : 'pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-[max(1rem,env(safe-area-inset-bottom))]'
                }`}
            >
                {showStickers && (
                    <StickerPicker
                        maxHeight={isMobile && viewportHeight > 0 ? Math.max(150, Math.min(340, viewportHeight - 150)) : undefined}
                        onClose={() => setShowStickers(false)}
                        onSelect={(url) => {
                            setShowStickers(false);
                            handleSend(undefined, `[STICKER]${url}`);
                        }}
                    />
                )}
                <input type="file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx" className="hidden" ref={fileInputRef} onChange={handleFileUpload} />
                {/* 📎 Paperclip Attachment Menu & AI Icebreaker Launcher */}
                <div className="relative flex-shrink-0" ref={attachmentMenuRef}>
                    {isRecording ? (
                        <button
                            type="button"
                            onClick={stopRecording}
                            className="h-10 sm:h-11 px-2.5 sm:px-3 bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 rounded-full sm:rounded-2xl transition-all flex items-center gap-1 animate-pulse shrink-0"
                            title="Stop Recording"
                        >
                            <Square className="w-4 h-4" fill="currentColor" />
                            <span className="text-[10px] sm:text-xs font-bold">{recordingTime}s</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setShowAttachmentMenu(!showAttachmentMenu)}
                            disabled={isUploadingMedia}
                            className={`h-10 w-10 sm:h-11 sm:w-11 flex items-center justify-center rounded-full sm:rounded-2xl transition-all duration-200 shrink-0 ${
                                showAttachmentMenu 
                                    ? 'bg-purple-600 text-white shadow-lg rotate-45 scale-105' 
                                    : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                            }`}
                            title="Attach Media & AI Icebreakers 📎"
                        >
                            <Paperclip className="w-5 h-5" />
                        </button>
                    )}

                    {/* Floating Glassmorphism Attachment Options Popup */}
                    {showAttachmentMenu && (
                        <div
                            style={isMobile && viewportHeight > 0 ? { maxHeight: `${Math.max(180, viewportHeight - 140)}px` } : undefined}
                            className="absolute bottom-full mb-2 left-0 w-64 max-h-[min(420px,calc(100dvh-160px))] overflow-y-auto bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl rounded-3xl p-2 shadow-2xl border border-gray-200/80 dark:border-gray-700/80 z-[3000] animate-in slide-in-from-bottom-3 duration-200 space-y-1"
                        >
                            <button
                                type="button"
                                onClick={() => {
                                    setShowAttachmentMenu(false);
                                    if (fileInputRef.current) fileInputRef.current.click();
                                }}
                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-gray-700 dark:text-gray-200 transition-all font-semibold text-xs text-left"
                            >
                                <span className="p-2 rounded-xl bg-indigo-500/10 text-indigo-500">
                                    <ImageIcon size={18} />
                                </span>
                                <div className="flex flex-col">
                                    <span className="font-bold text-xs text-gray-900 dark:text-white">Photo & Video Gallery</span>
                                    <span className="text-[10px] text-gray-400">Share pictures or videos</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setShowAttachmentMenu(false);
                                    startRecording();
                                }}
                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-rose-50 dark:hover:bg-rose-900/30 text-gray-700 dark:text-gray-200 transition-all font-semibold text-xs text-left"
                            >
                                <span className="p-2 rounded-xl bg-rose-500/10 text-rose-500">
                                    <Mic size={18} />
                                </span>
                                <div className="flex flex-col">
                                    <span className="font-bold text-xs text-gray-900 dark:text-white">Voice Note Record</span>
                                    <span className="text-[10px] text-gray-400">Record quick audio message</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setShowAttachmentMenu(false);
                                    setShowInstantCamera(true);
                                }}
                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-amber-50 dark:hover:bg-amber-900/30 text-gray-700 dark:text-gray-200 transition-all font-semibold text-xs text-left"
                            >
                                <span className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
                                    <Zap size={18} className="fill-amber-500" />
                                </span>
                                <div className="flex flex-col">
                                    <span className="font-bold text-xs text-gray-900 dark:text-white">Instant Snap (View Once)</span>
                                    <span className="text-[10px] text-gray-400">Camera snap with background music</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowAttachmentMenu(false);
                                    if (!showStickers) {
                                        inputRef.current?.blur();
                                    }
                                    setShowStickers(!showStickers);
                                }}
                                className="sticker-picker-toggle w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-emerald-50 dark:hover:bg-emerald-900/30 text-gray-700 dark:text-gray-200 transition-all font-semibold text-xs text-left"
                            >
                                <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500">
                                    <SmilePlus size={18} />
                                </span>
                                <div className="flex flex-col">
                                    <span className="font-bold text-xs text-gray-900 dark:text-white">Stickers & Emojis</span>
                                    <span className="text-[10px] text-gray-400">Interactive sticker packs</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setShowAttachmentMenu(false);
                                    handleIcebreaker();
                                }}
                                disabled={loadingAi}
                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-purple-50 dark:hover:bg-purple-900/30 text-gray-700 dark:text-gray-200 transition-all font-semibold text-xs text-left"
                            >
                                <span className="p-2 rounded-xl bg-purple-500/10 text-purple-500">
                                    <Sparkles size={18} className={loadingAi ? 'animate-spin' : ''} />
                                </span>
                                <div className="flex flex-col">
                                    <span className="font-bold text-xs text-indigo-600 dark:text-purple-400 flex items-center gap-1">
                                        ✨ AI Icebreaker Suggestion
                                    </span>
                                    <span className="text-[10px] text-gray-400">Generate creative conversation starter</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setShowAttachmentMenu(false);
                                    setShowJukebox(true);
                                }}
                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-pink-50 dark:hover:bg-pink-900/30 text-gray-700 dark:text-gray-200 transition-all font-semibold text-xs text-left"
                            >
                                <span className="p-2 rounded-xl bg-pink-500/10 text-pink-500">
                                    <Headphones size={18} />
                                </span>
                                <div className="flex flex-col">
                                    <span className="font-bold text-xs text-pink-600 dark:text-pink-400 flex items-center gap-1">
                                        🎧 Music & Video Jukebox
                                    </span>
                                    <span className="text-[10px] text-gray-400">Preview songs, watch videos & sync audio live</span>
                                </div>
                            </button>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => {
                        setShowAttachmentMenu(false);
                        setShowInstantCamera(true);
                    }}
                    disabled={isUploadingMedia || isRecording}
                    className="h-10 w-10 sm:h-11 sm:w-11 flex items-center justify-center rounded-full sm:rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-500 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200/70 dark:border-amber-800/60 transition-all flex-shrink-0 cursor-pointer disabled:opacity-50"
                    title="Send Instant Snap (View Once) ⚡"
                    aria-label="Send Instant Snap"
                >
                    <Zap className="w-[18px] h-[18px] sm:w-5 sm:h-5 fill-amber-500" />
                </button>

                <textarea
                    ref={inputRef}
                    rows={1}
                    value={inputText}
                    onChange={handleInput}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            if (isUploadingMedia || isSendingMediaRef.current) return;
                            if (inputText.trim() || stagedFile) {
                                handleSend();
                            }
                        }
                    }}
                    disabled={isUploadingMedia}
                    enterKeyHint="send"
                    autoComplete="off"
                    autoCorrect="on"
                    autoCapitalize="sentences"
                    spellCheck={true}
                    onFocus={() => {
                        if (typeof window !== 'undefined' && isMobile) {
                            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                            document.documentElement.scrollTop = 0;
                            document.body.scrollTop = 0;
                        }
                        [60, 200, 420].forEach((delay) => {
                            setTimeout(() => {
                                if (typeof window !== 'undefined' && isMobile) {
                                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                                }
                                if (scrollRef.current && !isUserScrollingRef.current) {
                                    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
                                }
                                if (!isMobile) {
                                    formRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                                }
                            }, delay);
                        });
                    }}
                    placeholder={isIncognito ? "⏳ Type a message (disappears in 24 hours)..." : (replyTo ? `Reply to ${replyTo.senderName}...` : "Type...")}
                    className={`flex-1 resize-none leading-5 rounded-2xl px-3.5 py-2.5 sm:px-5 sm:py-3 text-base sm:text-sm min-w-0 max-h-[120px] sm:max-h-[144px] focus:outline-none transition-colors ${
                        isIncognito
                            ? 'bg-slate-900 border border-purple-500/50 text-purple-100 placeholder:text-purple-400/60 focus:ring-2 focus:ring-purple-500/30 font-medium'
                            : 'bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder-gray-500 focus:ring-2 focus:ring-indigo-500/20'
                    }`}
                />

                <button
                    type="submit"
                    onMouseDown={(e) => e.preventDefault()}
                    disabled={isUploadingMedia || (!inputText.trim() && !stagedFile)}
                    className="h-10 w-10 sm:h-11 sm:w-11 flex items-center justify-center bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-full sm:rounded-2xl hover:shadow-lg hover:shadow-indigo-500/30 disabled:opacity-50 disabled:hover:shadow-none disabled:cursor-not-allowed transition-all flex-shrink-0 cursor-pointer"
                    title={isUploadingMedia ? "Uploading attachment..." : "Send Message"}
                >
                    {isUploadingMedia ? (
                        <div className="w-4 h-4 sm:w-5 sm:h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                        <Send className="w-[18px] h-[18px] sm:w-5 sm:h-5 -ml-0.5 sm:ml-0" />
                    )}
                </button>
            </form>

            {showGame && (
                <GameModal
                    onClose={() => setShowGame(false)}
                    partnerName={partnerInfo.name}
                    partnerId={partner.id}
                    initialMode={gameMode}
                    onSendChatMessage={(text) => handleSend(undefined, text)}
                />
            )}
            <GiftModal isOpen={showGiftModal} onClose={() => setShowGiftModal(false)} toUserId={partner.id} toUserName={partnerInfo.name} />

            {showInstantCamera && (
                <InstantCameraModal
                    recipientId={partner.id}
                    recipientName={partnerInfo.name}
                    initialMusicTrack={stagedStoryTrack}
                    onClose={() => {
                        setShowInstantCamera(false);
                        setStagedStoryTrack(null);
                    }}
                    onSuccess={() => {
                        setStagedStoryTrack(null);
                        api.chat.getHistory(partner.id).then(history => {
                            if (Array.isArray(history)) setMessages(history);
                        });
                    }}
                />
            )}

            {viewingInstantId && (
                <InstantViewerModal
                    instantId={viewingInstantId}
                    initialMediaUrl={viewingInstantUrl}
                    isOwn={viewingInstantIsOwn}
                    onClose={() => {
                        setViewingInstantId(null);
                        setViewingInstantUrl(null);
                        setViewingInstantIsOwn(false);
                    }}
                    onSnapBack={() => {
                        setShowInstantCamera(true);
                    }}
                />
            )}
            
            {/* Fullscreen Image/Video Overlay */}
            {fullscreenMedia && (
                <div className="fixed inset-0 z-[2010] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in zoom-in-95 duration-200" onClick={() => setFullscreenMedia(null)}>
                    {(() => {
                        const creator = fullscreenMedia.creator;
                        if (!creator) return null;
                        return (
                            <div 
                                className="absolute top-6 left-6 z-[2020] flex items-center gap-3 cursor-pointer hover:opacity-90 active:scale-95 transition-all bg-black/40 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 shadow-lg text-white"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setFullscreenMedia(null);
                                    handleViewAnyProfile(creator.id, creator.name, creator.photoUrl);
                                }}
                            >
                                <img 
                                    src={creator.photoUrl} 
                                    className="w-8 h-8 rounded-full border border-white/20 object-cover" 
                                    alt={creator.name}
                                    onError={(e) => {
                                        const target = e.target as HTMLImageElement;
                                        target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(creator.name)}`;
                                    }}
                                />
                                <div className="flex flex-col text-left">
                                    <span className="font-bold text-xs leading-tight">{creator.name}</span>
                                    <span className="text-[9px] text-white/60">View Profile</span>
                                </div>
                            </div>
                        );
                    })()}

                    <button className="absolute top-6 right-6 sm:top-8 sm:right-8 z-[2020] p-2 bg-white/20 hover:bg-white/40 text-white rounded-full backdrop-blur-md transition-all border border-white/30 cursor-pointer shadow-xl" onClick={(e) => { e.stopPropagation(); setFullscreenMedia(null); }}>
                        <X size={20} strokeWidth={3} />
                    </button>
                    <div className="relative max-w-full max-h-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                        {fullscreenMedia.type === 'video' ? (
                            <video src={fullscreenMedia.url} className="max-w-full max-h-full object-contain drop-shadow-2xl rounded-sm" controls autoPlay loop />
                        ) : (
                            <img src={fullscreenMedia.url} className="max-w-full max-h-full object-contain drop-shadow-2xl rounded-sm" alt="Fullscreen" />
                        )}

                        {/* Text Overlays rendered dynamically on top */}
                        {fullscreenMedia.texts && Array.isArray(fullscreenMedia.texts) && fullscreenMedia.texts.map((t: any, i: number) => (
                            <div key={i} className="absolute top-1/2 left-1/2 pointer-events-none" style={{ zIndex: 20, transform: `translate(${t.x}px, ${t.y}px)` }}>
                                <div 
                                    style={{ 
                                        transform: 'translate(-50%, -50%)',
                                        color: t.bgStyle === 'highlight' ? (t.color === 'white' ? 'black' : 'white') : t.color,
                                        backgroundColor: t.bgStyle === 'highlight' ? t.color : 'transparent',
                                        textShadow: t.bgStyle === 'neon' ? `0 0 10px ${t.color}, 0 0 20px ${t.color}, 0 0 30px ${t.color}` : (t.bgStyle === 'plain' ? '0px 2px 15px rgba(0,0,0,0.8)' : 'none'),
                                        fontSize: `clamp(${1.0 * t.scale}rem, ${4 * t.scale}vw, ${2.2 * t.scale}rem)`,
                                        fontFamily: t.fontFamily,
                                        fontWeight: 'bold',
                                        whiteSpace: 'pre-wrap',
                                        padding: t.bgStyle === 'highlight' ? '6px 12px' : '0',
                                        borderRadius: t.bgStyle === 'highlight' ? '8px' : '0',
                                        textAlign: 'center'
                                    }}
                                >
                                    {t.text}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Fullscreen YouTube Modal Overlay */}
            {fullscreenYoutubeId && (
                <div 
                    className="fixed inset-0 z-[2010] bg-black/95 backdrop-blur-sm flex items-center justify-center p-0 sm:p-6 animate-in fade-in zoom-in-95 duration-200" 
                    onClick={() => setFullscreenYoutubeId(null)}
                >
                    <button 
                        className="absolute top-4 right-4 sm:top-8 sm:right-8 z-[2020] p-2.5 bg-black/60 hover:bg-black/80 text-white rounded-full backdrop-blur-md transition-all border border-white/20 cursor-pointer shadow-2xl flex items-center justify-center" 
                        onClick={(e) => { e.stopPropagation(); setFullscreenYoutubeId(null); }}
                        title="Close Video"
                    >
                        <X size={20} strokeWidth={3} />
                    </button>
                    <div className="w-full sm:max-w-4xl aspect-video bg-black rounded-none sm:rounded-2xl overflow-hidden shadow-[0_25px_60px_rgba(0,0,0,0.8)] border-0 sm:border sm:border-white/10" onClick={(e) => e.stopPropagation()}>
                        <iframe
                            src={`https://www.youtube.com/embed/${fullscreenYoutubeId}?autoplay=1&enablejsapi=1&origin=${encodeURIComponent(typeof window !== 'undefined' && window.location.origin.startsWith('http') && !window.location.origin.includes('localhost') ? window.location.origin : 'https://www.lifepartnerai.in')}&playsinline=1&rel=0`}
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                            allowFullScreen
                            title="YouTube Fullscreen Video"
                        ></iframe>
                    </div>
                </div>
            )}

            {/* Attachment Image Editor Modal */}
            {showImageEditor && stagedPreviewUrl && stagedFile && (
                <div className="fixed inset-0 z-[2015] bg-slate-950 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden animate-in fade-in duration-200">
                    <div className="w-full h-auto md:h-full flex flex-col md:flex-row relative">
                        
                        {/* Editor viewport (Left/Top) */}
                        <div className="relative w-full md:flex-1 h-[350px] sm:h-[400px] md:h-full bg-slate-950 shrink-0 md:shrink overflow-hidden">
                            {/* Applying active filter live to Cropper container style */}
                            <div className="absolute inset-0" style={{ filter: activeFilter !== 'none' ? activeFilter : 'none' }}>
                                {/* @ts-ignore */}
                                <Cropper
                                    image={stagedPreviewUrl}
                                    crop={crop}
                                    zoom={zoom}
                                    rotation={rotation}
                                    aspect={1}
                                    onCropChange={setCrop}
                                    onCropComplete={onCropComplete}
                                    onZoomChange={setZoom}
                                    onRotationChange={setRotation}
                                    style={{
                                        containerStyle: { background: '#090d16' },
                                    }}
                                />
                            </div>
                        </div>

                        {/* Editor Controls viewport (Right/Bottom) */}
                        <div className="w-full md:w-[360px] p-6 flex flex-col gap-6 justify-between bg-slate-900/90 md:bg-slate-900/50 backdrop-blur-lg md:backdrop-blur-none select-none text-white border-t md:border-t-0 md:border-l border-white/10 shrink-0 md:h-full md:overflow-y-auto">
                            <div className="flex flex-col gap-5">
                                <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                    <h3 className="font-bold text-lg text-indigo-400">Edit Attachment</h3>
                                    <span className="text-[10px] bg-indigo-500/20 text-indigo-400 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">Image</span>
                                </div>

                                {/* Rotational Control */}
                                <div className="flex flex-col gap-2">
                                    <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Orientation</label>
                                    <button
                                        type="button"
                                        onClick={() => setRotation((prev) => (prev + 90) % 360)}
                                        className="w-full py-2.5 bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 rounded-xl flex items-center justify-center gap-2 transition-all font-semibold text-sm cursor-pointer shadow-sm"
                                    >
                                        <RotateCw size={16} />
                                        Rotate 90° ({rotation}°)
                                    </button>
                                </div>

                                {/* Zoom Slider Control */}
                                <div className="flex flex-col gap-2">
                                    <div className="flex justify-between items-center text-xs font-bold text-gray-400 uppercase tracking-wider">
                                        <span>Zoom</span>
                                        <span className="font-mono text-[10px] text-indigo-400">{zoom.toFixed(1)}x</span>
                                    </div>
                                    <input
                                        type="range"
                                        min={1}
                                        max={3}
                                        step={0.1}
                                        value={zoom}
                                        onChange={(e) => setZoom(Number(e.target.value))}
                                        className="w-full accent-indigo-500 cursor-pointer h-1.5 bg-gray-700 rounded-lg appearance-none"
                                    />
                                </div>

                                {/* Color Filters shelf */}
                                <div className="flex flex-col gap-2.5">
                                    <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Color Filters</label>
                                    <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">
                                        {FILTER_PRESETS.map((f) => (
                                            <button
                                                key={f.name}
                                                type="button"
                                                onClick={() => setActiveFilter(f.value)}
                                                className={`flex flex-col items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                                                    activeFilter === f.value ? 'scale-105' : 'opacity-60 hover:opacity-100'
                                                }`}
                                            >
                                                <div 
                                                    className="relative w-12 h-12 rounded-xl overflow-hidden border-2 shadow-md transition-all shrink-0 bg-neutral-800"
                                                    style={{ borderColor: activeFilter === f.value ? '#6366f1' : 'rgba(255,255,255,0.1)' }}
                                                >
                                                    <img 
                                                        src={stagedPreviewUrl} 
                                                        className="w-full h-full object-cover" 
                                                        style={{ filter: f.value }} 
                                                        alt=""
                                                    />
                                                </div>
                                                <span className={`text-[10px] font-semibold tracking-wide ${activeFilter === f.value ? 'text-indigo-400' : 'text-gray-400'}`}>
                                                    {f.name}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Actions View */}
                            <div className="flex flex-col gap-2.5 border-t border-white/10 pt-4 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => handleSaveEditedImage(true)}
                                    disabled={isEditingImage || !croppedAreaPixels}
                                    className="w-full py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:from-indigo-800/50 disabled:to-purple-800/50 text-white font-bold rounded-xl active:scale-[0.98] transition-all text-sm cursor-pointer shadow-md shadow-indigo-950 flex items-center justify-center gap-2 disabled:opacity-50"
                                >
                                    {isEditingImage ? (
                                        <>
                                            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                                            Sending...
                                        </>
                                    ) : (
                                        <>
                                            <Send size={14} />
                                            Save & Send
                                        </>
                                    )}
                                </button>
                                
                                <div className="flex gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setShowImageEditor(false)}
                                        disabled={isEditingImage}
                                        className="flex-1 py-2.5 bg-white/5 hover:bg-white/10 text-white font-bold rounded-xl border border-white/10 active:scale-95 transition-all text-sm cursor-pointer disabled:opacity-50"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleSaveEditedImage(false)}
                                        disabled={isEditingImage || !croppedAreaPixels}
                                        className="flex-1 py-2.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-400 font-bold rounded-xl border border-indigo-500/25 active:scale-95 transition-all text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center animate-in duration-200"
                                    >
                                        Save
                                    </button>
                                </div>
                            </div>
                        </div>

                    </div>
                </div>
            )}

            {/* Delete Message Modal */}
            {deleteMenuMsgId && (() => {
                const msgToDelete = messages.find(m => m.id === deleteMenuMsgId);
                if (!msgToDelete) return null;
                const isMyMsg = msgToDelete.senderId !== partner.id;
                
                return (
                    <div className="fixed inset-0 z-[2010] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200" onClick={() => setDeleteMenuMsgId(null)}>
                        <div className="bg-white dark:bg-gray-900 rounded-t-3xl sm:rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                            <div className="p-5 text-center border-b border-gray-100 dark:border-gray-800">
                                <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 text-red-600 rounded-full flex items-center justify-center mx-auto mb-2.5 shadow-inner">
                                    <Trash2 size={24} />
                                </div>
                                <h3 className="font-bold text-lg text-gray-900 dark:text-white">Delete Message</h3>
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                                    {isMyMsg 
                                        ? "Choose whether to remove this message for only yourself or for everyone in this chat." 
                                        : "Remove this message from your chat history."}
                                </p>
                            </div>
                            <div className="p-3 flex flex-col gap-2">
                                <button 
                                    onClick={() => handleDeleteMessage(msgToDelete.id, 'me')} 
                                    className="w-full p-3.5 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                                >
                                    <Trash2 size={16} className="text-gray-500" />
                                    <span>Delete for me</span>
                                </button>
                                {isMyMsg && (
                                    <button 
                                        onClick={() => handleDeleteMessage(msgToDelete.id, 'everyone')} 
                                        className="w-full p-3.5 rounded-2xl bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                                    >
                                        <Trash2 size={16} className="text-red-500" />
                                        <span>Delete for everyone</span>
                                    </button>
                                )}
                                <div className="h-px bg-gray-100 dark:bg-gray-800 my-0.5"></div>
                                <button 
                                    onClick={() => setDeleteMenuMsgId(null)} 
                                    className="w-full p-3 rounded-2xl text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800/50 font-medium transition-all cursor-pointer"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {showClearChatModal && (
                <div className="fixed inset-0 z-[2010] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowClearChatModal(false)}>
                    <div className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 border border-gray-100 dark:border-gray-800" onClick={e => e.stopPropagation()}>
                        <div className="p-6 text-center border-b border-gray-100 dark:border-gray-800">
                            <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 text-red-600 rounded-full flex items-center justify-center mx-auto mb-3 shadow-inner">
                                <Trash2 size={24} />
                            </div>
                            <h3 className="font-bold text-lg text-gray-900 dark:text-white">Clear Chat History</h3>
                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
                                Choose how you want to clear chat history with <span className="font-semibold text-gray-700 dark:text-gray-300">{partner.name || 'this contact'}</span>.
                            </p>
                        </div>
                        <div className="p-2.5 flex flex-col gap-1.5">
                            <button 
                                onClick={() => handleClearChat('me')} 
                                className="w-full text-center p-3.5 rounded-2xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200 font-medium transition-all"
                            >
                                Clear for me
                            </button>
                            <button 
                                onClick={() => handleClearChat('everyone')} 
                                className="w-full text-center p-3.5 rounded-2xl hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 font-bold transition-all"
                            >
                                Clear for everyone
                            </button>
                            <div className="h-px bg-gray-100 dark:bg-gray-800 my-0.5"></div>
                            <button 
                                onClick={() => setShowClearChatModal(false)} 
                                className="w-full text-center p-3.5 rounded-2xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 font-medium transition-all"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Block & Report User Modal */}
            {showBlockModal && (
                <div 
                    className="fixed inset-0 z-[3100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" 
                    onClick={() => !isBlocking && setShowBlockModal(false)}
                >
                    <div 
                        className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 border border-red-100 dark:border-red-900/40" 
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="p-5 sm:p-6 bg-red-50 dark:bg-red-950/30 border-b border-red-100 dark:border-red-900/40 text-center relative">
                            <button
                                onClick={() => !isBlocking && setShowBlockModal(false)}
                                className="absolute right-4 top-4 p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full hover:bg-white/50 dark:hover:bg-gray-800 transition-colors"
                            >
                                <X size={18} />
                            </button>
                            <div className="w-14 h-14 bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner ring-4 ring-red-50 dark:ring-red-950">
                                <Ban size={28} />
                            </div>
                            <h3 className="font-bold text-lg sm:text-xl text-gray-900 dark:text-white">
                                Block {partnerInfo.name || 'User'}?
                            </h3>
                            <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mt-1">
                                Keep your profile safe from inappropriate messages or harassment.
                            </p>
                        </div>

                        {/* Modal Body */}
                        <div className="p-5 sm:p-6 space-y-4 flex-1 min-h-0 overflow-y-auto">
                            {/* Safety Notice */}
                            <div className="p-3.5 bg-gray-50 dark:bg-gray-800/60 rounded-2xl border border-gray-100 dark:border-gray-700/60 text-xs text-gray-600 dark:text-gray-300 space-y-1.5">
                                <div className="flex items-start gap-2">
                                    <span className="text-red-500 font-bold">•</span>
                                    <span>This conversation will be permanently closed.</span>
                                </div>
                                <div className="flex items-start gap-2">
                                    <span className="text-red-500 font-bold">•</span>
                                    <span>{partnerInfo.name || 'They'} will be removed from your matches.</span>
                                </div>
                                <div className="flex items-start gap-2">
                                    <span className="text-red-500 font-bold">•</span>
                                    <span>They won't be able to message, call, or view your profile again.</span>
                                </div>
                            </div>

                            {/* Reported Message Preview (if triggered from message action) */}
                            {reportedMessageSnippet && (
                                <div className="bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-3 text-xs">
                                    <span className="font-bold text-amber-800 dark:text-amber-300 block mb-1">
                                        Flagged Inappropriate Message:
                                    </span>
                                    <p className="text-gray-700 dark:text-gray-300 italic line-clamp-3 bg-white/70 dark:bg-gray-800/70 p-2 rounded-xl border border-amber-100 dark:border-amber-900/30">
                                        &ldquo;{reportedMessageSnippet}&rdquo;
                                    </p>
                                </div>
                            )}

                            {/* Reason selection */}
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                                    Reason for Blocking
                                </label>
                                <div className="relative">
                                    <select
                                        value={blockReason}
                                        onChange={(e) => setBlockReason(e.target.value)}
                                        disabled={isBlocking}
                                        className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3.5 py-2.5 text-sm text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-red-500 transition-all cursor-pointer font-medium"
                                    >
                                        <option value="Inappropriate or offensive messages">Inappropriate or offensive messages</option>
                                        <option value="Harassment, abuse, or bullying">Harassment, abuse, or bullying</option>
                                        <option value="Inappropriate photos, media, or sexual content">Inappropriate photos, media, or sexual content</option>
                                        <option value="Fake profile, spam, or scammer">Fake profile, spam, or scammer</option>
                                        <option value="Asking for money or financial requests">Asking for money or financial requests</option>
                                        <option value="Other safety concern">Other safety concern</option>
                                    </select>
                                </div>
                            </div>

                            {/* Additional details */}
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                                    Additional Details (Optional)
                                </label>
                                <textarea
                                    value={blockDetails}
                                    onChange={(e) => setBlockDetails(e.target.value)}
                                    placeholder="Explain why this message or user was inappropriate..."
                                    disabled={isBlocking}
                                    rows={2}
                                    className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-xs sm:text-sm text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-red-500 transition-all placeholder:text-gray-400 resize-none"
                                />
                            </div>

                            {/* Report checkbox */}
                            <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-gray-600 dark:text-gray-400">
                                <input
                                    type="checkbox"
                                    checked={alsoReportUser}
                                    onChange={(e) => setAlsoReportUser(e.target.checked)}
                                    disabled={isBlocking}
                                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-gray-300 dark:border-gray-700 cursor-pointer"
                                />
                                <span>Also report this user to LifePartner AI Safety Team</span>
                            </label>
                        </div>

                        {/* Footer buttons */}
                        <div className="p-4 sm:p-5 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-800 flex gap-2.5">
                            <button
                                type="button"
                                onClick={() => setShowBlockModal(false)}
                                disabled={isBlocking}
                                className="flex-1 py-2.5 px-4 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 font-semibold text-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition-all disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmBlock}
                                disabled={isBlocking}
                                className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm shadow-md hover:shadow-lg hover:shadow-red-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                            >
                                {isBlocking ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        <span>Blocking...</span>
                                    </>
                                ) : (
                                    <>
                                        <Ban size={16} />
                                        <span>Block User</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showProfile && fullProfile && (
                <ProfileModal
                    profile={fullProfile}
                    currentUser={user}
                    isConnectedProp={true}
                    onClose={() => setShowProfile(false)}
                    onConnect={() => { }}
                />
            )}

            {showDateModal && (
                <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in p-4" onClick={() => setShowDateModal(false)}>
                    <div className="bg-white dark:bg-gray-800 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-gray-100 dark:border-gray-700 animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        <div className="p-6 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-rose-50 dark:bg-rose-950/20">
                            <h3 className="font-bold text-xl text-rose-900 dark:text-rose-100 flex items-center gap-2">
                                🛡️ Schedule a Safe Date
                            </h3>
                            <button onClick={() => setShowDateModal(false)} className="p-2 bg-white/50 hover:bg-white dark:bg-gray-800/50 dark:hover:bg-gray-700 rounded-full transition-all text-gray-500 hover:text-rose-500">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="p-6 space-y-5">
                            <div className="bg-rose-50/50 dark:bg-rose-900/10 p-4 rounded-2xl border border-rose-100 dark:border-rose-900/50 space-y-3">
                                <p className="text-sm text-rose-800 dark:text-rose-200 font-medium">
                                    For your safety, all dates scheduled through the app activate the <strong>Women's Safety Kit</strong> automatically.
                                </p>
                                <details className="group cursor-pointer">
                                    <summary className="text-xs font-bold text-rose-600 dark:text-rose-400 select-none flex items-center gap-1">
                                        How it works
                                        <span className="transition group-open:rotate-180">▼</span>
                                    </summary>
                                    <ul className="mt-2 space-y-2 text-xs text-rose-700/80 dark:text-rose-300/80 list-disc pl-4">
                                        <li><strong>Date Mode:</strong> A safety overlay appears during your date, giving you one-tap access to a "Fake Call" to escape awkward situations.</li>
                                        <li><strong>Angel Check-in:</strong> 45 minutes into your date, we automatically send you a push notification asking if you're safe.</li>
                                        <li><strong>SOS Escalation:</strong> If you ignore the check-in for 15 minutes, we instantly email your exact GPS location to your Emergency Contact.</li>
                                    </ul>
                                </details>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-sm font-bold text-gray-700 dark:text-gray-300 ml-1">Where are you meeting?</label>
                                <input 
                                    type="text" 
                                    placeholder="e.g. Starbucks, MG Road (Public Place)"
                                    className="w-full p-4 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl focus:ring-2 focus:ring-rose-500 focus:outline-none transition-all"
                                    value={dateForm.location}
                                    onChange={(e) => setDateForm({ ...dateForm, location: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-sm font-bold text-gray-700 dark:text-gray-300 ml-1">When?</label>
                                <input 
                                    type="datetime-local" 
                                    className="w-full p-4 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl focus:ring-2 focus:ring-rose-500 text-gray-900 dark:text-gray-100 focus:outline-none transition-all"
                                    value={dateForm.date}
                                    onChange={(e) => setDateForm({ ...dateForm, date: e.target.value })}
                                />
                            </div>
                            <button 
                                onClick={handleProposeDate}
                                disabled={dateLoading || !dateForm.location || !dateForm.date}
                                className="w-full py-4 bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white font-bold rounded-2xl shadow-lg shadow-rose-500/20 disabled:opacity-50 transition-all mt-6 active:scale-[0.98]"
                            >
                                {dateLoading ? "Sending Invite..." : "Send Date Invitation"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Chat Music & Video Vibe Jukebox */}
            {showJukebox && (
                <ChatMusicJukebox
                    onClose={() => setShowJukebox(false)}
                    currentUser={user}
                    partnerName={partner?.name}
                    onShareTrackToChat={(track) => {
                        const payloadObj = {
                            title: track.title,
                            artist: track.artist,
                            coverUrl: track.coverUrl,
                            audioUrl: track.audioUrl,
                            videoUrl: track.videoUrl || ''
                        };
                        const musicPayload = `[MUSIC_SHARE:${encodeURIComponent(JSON.stringify(payloadObj))}]`;
                        handleSend(undefined, musicPayload);
                        setShowJukebox(false);
                        toast.success('Track & video shared to chat!');
                    }}
                    onCreateStoryWithTrack={(track) => {
                        setStagedStoryTrack(track);
                        setShowInstantCamera(true);
                    }}
                    onStartSyncTrack={(track) => {
                        if (syncedAudioRef.current) {
                            syncedAudioRef.current.pause();
                            syncedAudioRef.current = null;
                        }
                        const audio = new Audio(track.audioUrl);
                        syncedAudioRef.current = audio;
                        audio.volume = 0.8;
                        audio.onended = () => {
                            setActiveSyncedTrack(null);
                            syncedAudioRef.current = null;
                        };
                        audio.play().then(() => {
                            setActiveSyncedTrack({
                                title: track.title,
                                artist: track.artist,
                                coverUrl: track.coverUrl,
                                audioUrl: track.audioUrl,
                                videoUrl: track.videoUrl || '',
                                isPlaying: true
                            });
                        }).catch(() => {
                            setActiveSyncedTrack({
                                title: track.title,
                                artist: track.artist,
                                coverUrl: track.coverUrl,
                                audioUrl: track.audioUrl,
                                videoUrl: track.videoUrl || '',
                                isPlaying: false
                            });
                        });

                        if (socket && partner.id) {
                            socket.emit("music_play_sync", {
                                to: partner.id,
                                title: track.title,
                                artist: track.artist,
                                coverUrl: track.coverUrl,
                                audioUrl: track.audioUrl,
                                videoUrl: track.videoUrl || ''
                            });
                            toast.success(`🎧 Synced "${track.title}" with match!`);
                        }

                        const payloadObj = {
                            title: track.title,
                            artist: track.artist,
                            coverUrl: track.coverUrl,
                            audioUrl: track.audioUrl,
                            videoUrl: track.videoUrl || ''
                        };
                        const musicPayload = `[MUSIC_SHARE:${encodeURIComponent(JSON.stringify(payloadObj))}]`;
                        handleSend(undefined, musicPayload);
                        setShowJukebox(false);
                    }}
                />
            )}
        </div>
    );
}

