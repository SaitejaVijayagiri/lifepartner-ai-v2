import { useEffect, useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Volume2, VolumeX, Trash2, X, ChevronLeft, ChevronRight, Heart, Send, MessageCircle, Eye, Star, MapPin, MessageSquareText, Hourglass, Camera, AtSign, Hash, Clock, Lock, Loader2, RefreshCw, Share2, SmilePlus, Check } from 'lucide-react';
import { api } from '@/lib/api';
import { getProfilePhotoUrl, filterActiveStories, isStoryActive, isStoryHighlight, isProfilePhotoBlurred } from '@/lib/utils';
import { useSocket } from '@/context/SocketContext';
import StoryMusicSticker from './StoryMusicSticker';
import { MUSIC_CATALOG } from './StoryMusicStudio';
import { useToast } from '@/components/ui/Toast';
import { notifyIfPhotoRequired } from '@/lib/photoRequirement';
import { useVisualViewport } from '@/lib/useVisualViewport';

interface Story {
    id: string;
    url: string;
    type: 'image' | 'video';
    createdAt: string;
    expiresAt?: string;
    music?: string;
    isHighlight?: boolean;
    views?: { userId: string, name: string, photoUrl: string, viewedAt: string }[];
    likes?: { userId: string, name: string, likedAt: string }[];
    reactions?: { userId: string, name: string, emoji: string, reactedAt: string }[];
}

interface User {
    id: string;
    name: string;
    photoUrl?: string;
    avatar_url?: string;
    full_name?: string;
    isBlurred?: boolean;
    photo_privacy?: string;
}

export interface StoryQueueItem {
    user: User;
    stories: Story[];
    initialIndex?: number;
}

interface StoryModalProps {
    stories: Story[];
    initialIndex?: number;
    user: User;
    currentUser: any;
    userQueue?: StoryQueueItem[];
    initialQueueIndex?: number;
    onQueueUserChange?: (newQueueIndex: number) => void;
    onClose: () => void;
    onDelete?: (storyId: string) => void;
    onViewProfile?: (userId: string, userName?: string, userPhotoUrl?: string) => void;
    onStoryViewed?: (storyId: string, targetUserId: string) => void;
    onHighlightToggle?: (storyId: string, isHighlight: boolean, highlightTitle?: string) => void;
}

const StoryModal = ({
    stories = [],
    initialIndex = 0,
    user,
    onClose,
    currentUser,
    userQueue,
    initialQueueIndex = 0,
    onQueueUserChange,
    onDelete,
    onViewProfile,
    onStoryViewed,
    onHighlightToggle
}: StoryModalProps) => {
    const router = useRouter();
    const toast = useToast();
    const { isMobile: isViewportMobile, isKeyboardOpen, viewportHeight, viewportTop } = useVisualViewport();
    const { socket, onlineUsers } = useSocket() as any;

    const hasUserQueue = Array.isArray(userQueue) && userQueue.length > 0;
    const [queueIndex, setQueueIndex] = useState(hasUserQueue ? Math.min(initialQueueIndex, userQueue!.length - 1) : 0);
    const [queueOverrides, setQueueOverrides] = useState<Record<string, Story[]>>({});
    const [currentIndex, setCurrentIndex] = useState(initialIndex);
    const [progress, setProgress] = useState(0);
    const [isPaused, setIsPaused] = useState(false);
    const [isHoldingClean, setIsHoldingClean] = useState(false);
    const [replyText, setReplyText] = useState('');
    const [showReactionsBar, setShowReactionsBar] = useState(false);
    const [isLiked, setIsLiked] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [isViewsOpen, setIsViewsOpen] = useState(false);
    const [localLikes, setLocalLikes] = useState(0);
    const [isMediaReady, setIsMediaReady] = useState(false);
    const [mediaError, setMediaError] = useState(false);
    const [mediaRetryKey, setMediaRetryKey] = useState(0);

    const activeQueueEntry = hasUserQueue ? userQueue![Math.min(queueIndex, userQueue!.length - 1)] : null;
    const activeUser: User = activeQueueEntry?.user || user;
    const activeUserId = String(activeUser?.id || (activeUser as any)?.userId || 'me');
    const rawUserStories = queueOverrides[activeUserId] ?? activeQueueEntry?.stories ?? stories;

    const activeStoriesList = useMemo(() => filterActiveStories(rawUserStories || []), [rawUserStories]);
    const [storiesList, setStoriesList] = useState<Story[]>(activeStoriesList);
    const [isAudioMuted, setIsAudioMuted] = useState(false);
    const [audioCurrentTime, setAudioCurrentTime] = useState(0);
    const [swipeYOffset, setSwipeYOffset] = useState(0);

    // Interactive sticker state (Q&A + Emoji Slider + Highlight naming)
    const [activeQuestionSticker, setActiveQuestionSticker] = useState<any | null>(null);
    const [questionAnswer, setQuestionAnswer] = useState('');
    const [submittingSticker, setSubmittingSticker] = useState(false);
    const [sliderVotes, setSliderVotes] = useState<Record<string, number>>({});
    const [answeredStickerIds, setAnsweredStickerIds] = useState<Record<string, boolean>>({});
    const [showHighlightPrompt, setShowHighlightPrompt] = useState(false);
    const [highlightTitleInput, setHighlightTitleInput] = useState('');
    const [doubleTapHearts, setDoubleTapHearts] = useState<{ id: number; x: number; y: number }[]>([]);

    useEffect(() => {
        if (hasUserQueue) {
            setQueueIndex(Math.min(initialQueueIndex, userQueue!.length - 1));
        }
    }, [hasUserQueue, initialQueueIndex]);

    useEffect(() => {
        const filtered = filterActiveStories(rawUserStories || []);
        if (filtered.length === 0) {
            if (hasUserQueue && queueIndex < userQueue!.length - 1) {
                setQueueIndex(q => q + 1);
                setCurrentIndex(0);
                setProgress(0);
                return;
            }
            onClose();
            return;
        }
        setStoriesList(filtered);
        setCurrentIndex(prev => Math.min(prev, filtered.length - 1));
    }, [rawUserStories, queueIndex, hasUserQueue]);

    const story = (storiesList && storiesList[currentIndex]) ? (storiesList[currentIndex] as any) : null;
    const [isHighlighted, setIsHighlighted] = useState(Boolean(story?.isHighlight));
    const [flyingReactions, setFlyingReactions] = useState<{ id: number, emoji: string, left: number }[]>([]);

    // Resolve currentUser's ID — backend /profile/me returns 'userId', not 'id'
    const currentUserId = currentUser?.id || currentUser?.userId || currentUser?._id;
    const storyUserId = activeUser?.id || (activeUser as any)?.userId || (activeUser as any)?._id || story?.userId || story?.user_id;
    const isOwner = Boolean(
        (currentUserId && storyUserId && String(currentUserId) === String(storyUserId)) ||
        storyUserId === 'me' ||
        currentUserId === 'me' ||
        activeUser?.name === 'You' ||
        (currentUser && (activeUser?.name === currentUser?.name || activeUser?.name === currentUser?.full_name))
    );

    const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

    // Live Views / Likes / Reactions / Sticker Responses State for active slide
    const [viewsList, setViewsList] = useState<any[]>(story?.views || []);
    const [likesList, setLikesList] = useState<any[]>(story?.likes || []);
    const [reactionsList, setReactionsList] = useState<any[]>(story?.reactions || []);
    const [stickerResponsesList, setStickerResponsesList] = useState<any[]>(story?.stickerResponses || []);

    useEffect(() => {
        if (!story) return;
        const likes = Array.isArray(story.likes) ? story.likes : [];
        const reactions = Array.isArray(story.reactions) ? story.reactions : [];
        const sResponses = Array.isArray(story.stickerResponses) ? story.stickerResponses : [];
        setIsHighlighted(Boolean(story.isHighlight || story.is_highlight));
        setViewsList(Array.isArray(story.views) ? story.views : []);
        setLikesList(likes);
        setReactionsList(reactions);
        setStickerResponsesList(sResponses);
        setLocalLikes(likes.length);
        setIsLiked(Boolean(currentUserId && likes.some((l: any) => String(l.userId || l.user_id) === String(currentUserId))));
        setIsMediaReady(false);
        setMediaError(false);
        setProgress(0);
        setShowReactionsBar(false);
        setActiveQuestionSticker(null);
        setShowHighlightPrompt(false);
    }, [story?.id, currentUserId]);

    const triggerReaction = async (emoji: string) => {
        const id = Date.now() + Math.random();
        const left = Math.floor(Math.random() * 60) + 20;
        setFlyingReactions(prev => [...prev, { id, emoji, left }]);

        setTimeout(() => {
            setFlyingReactions(prev => prev.filter(r => r.id !== id));
        }, 1500);

        if (!story?.id || !activeUser?.id) return;
        try {
            await api.profile.reactToStory(activeUser.id, story.id, emoji);
            if (currentUserId) {
                setReactionsList(prev => [
                    ...prev.filter((r: any) => String(r.userId) !== String(currentUserId)),
                    { userId: currentUserId, name: currentUser?.full_name || currentUser?.name || 'You', emoji, reactedAt: new Date().toISOString() }
                ]);
            }
            toast.success(`Reacted ${emoji}`);
            setShowReactionsBar(false);
        } catch (e: any) {
            toast.error(e?.message || 'Could not send reaction');
        }
    };

    useEffect(() => {
        if (!socket || !isOwner || !story?.id) return;

        const handleLiveStoryView = (data: any) => {
            if (data && String(data.storyId) === String(story.id)) {
                const vId = data.viewerId || data.from || data.userId;
                if (!vId) return;
                setViewsList(prev => {
                    const existingIdx = prev.findIndex((v: any) => String(v.userId || v.user_id) === String(vId));
                    if (existingIdx !== -1) {
                        const updated = [...prev];
                        updated[existingIdx] = {
                            ...updated[existingIdx],
                            viewedAt: data.viewedAt || new Date().toISOString(),
                            ...(data.viewerPhoto ? { photoUrl: data.viewerPhoto } : {})
                        };
                        return updated;
                    }
                    return [
                        ...prev,
                        {
                            userId: vId,
                            name: data.viewerName || 'Member',
                            photoUrl: data.viewerPhoto || '',
                            isBlurred: Boolean(data.isBlurred),
                            viewedAt: data.viewedAt || new Date().toISOString()
                        }
                    ];
                });
            }
        };

        const handleLiveStoryLike = (data: any) => {
            if (!data || String(data.storyId) !== String(story.id) || !data.userId) return;
            setLikesList(prev => {
                if (!data.liked) {
                    const next = prev.filter((l: any) => String(l.userId) !== String(data.userId));
                    setLocalLikes(next.length);
                    return next;
                }
                if (prev.some((l: any) => String(l.userId) === String(data.userId))) return prev;
                const next = [...prev, { userId: data.userId, name: data.name || 'Member', photoUrl: data.photoUrl || '', isBlurred: Boolean(data.isBlurred), likedAt: data.likedAt || new Date().toISOString() }];
                setLocalLikes(next.length);
                return next;
            });
        };

        const handleLiveStoryReact = (data: any) => {
            if (!data || String(data.storyId) !== String(story.id) || !data.userId) return;
            setReactionsList(prev => [
                ...prev.filter((r: any) => String(r.userId) !== String(data.userId)),
                { userId: data.userId, name: data.name || 'Member', photoUrl: data.photoUrl || '', isBlurred: Boolean(data.isBlurred), emoji: data.emoji, reactedAt: data.reactedAt || new Date().toISOString() }
            ]);
        };

        const handleLiveStickerResponse = (data: any) => {
            if (!data || String(data.storyId) !== String(story.id) || !data.response) return;
            setStickerResponsesList(prev => [...prev, data.response]);
        };

        socket.on('story:viewed', handleLiveStoryView);
        socket.on('storyView', handleLiveStoryView);
        socket.on('story:liked', handleLiveStoryLike);
        socket.on('story:reacted', handleLiveStoryReact);
        socket.on('story:sticker_response', handleLiveStickerResponse);

        return () => {
            socket.off('story:viewed', handleLiveStoryView);
            socket.off('storyView', handleLiveStoryView);
            socket.off('story:liked', handleLiveStoryLike);
            socket.off('story:reacted', handleLiveStoryReact);
            socket.off('story:sticker_response', handleLiveStickerResponse);
        };
    }, [socket, isOwner, story?.id]);
    
    // Audio, Video, Image & Gesture Refs
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastTapRef = useRef<{ time: number; relX: number }>({ time: 0, relX: 0.5 });
    const touchMetaRef = useRef<{ x: number; y: number; startTime: number; wasHolding: boolean; pointerId: number | null }>({
        x: 0, y: 0, startTime: 0, wasHolding: false, pointerId: null
    });

    const MUSIC_TRACKS: Record<string, { name: string, url: string }> = {
        'lofi': { name: 'Chill Lo-Fi ☕', url: 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3' },
        'romantic': { name: 'Romantic Piano 💖', url: 'https://cdn.pixabay.com/download/audio/2022/03/10/audio_c8c8a73467.mp3' },
        'upbeat': { name: 'Upbeat Pop 🕺', url: 'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3' },
        'cinematic': { name: 'Epic Vibe 🎬', url: 'https://cdn.pixabay.com/download/audio/2022/01/18/audio_d0a13f69d2.mp3' },
        'acoustic': { name: 'Acoustic Guitar 🎸', url: 'https://cdn.pixabay.com/download/audio/2022/02/10/audio_fc48af67b2.mp3' },
        'electronic': { name: 'Electronic 🎧', url: 'https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8c8a73467.mp3' },
        'bollywood': { name: 'Desi Beats 🥁', url: 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3' },
        'devotional': { name: 'Devotional Flute 🕉️', url: 'https://cdn.pixabay.com/download/audio/2022/01/26/audio_9bc6b3a0cc.mp3' },
        'pop': { name: 'Summer Pop ☀️', url: 'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3' },
        'jazz': { name: 'Midnight Jazz 🎷', url: 'https://cdn.pixabay.com/download/audio/2022/02/10/audio_fc48af67b2.mp3' },
        'retro': { name: 'Synthwave Retro ⚡', url: 'https://cdn.pixabay.com/download/audio/2022/01/18/audio_d0a13f69d2.mp3' },
        'classical': { name: 'Symphony Classic 🎻', url: 'https://cdn.pixabay.com/download/audio/2022/03/10/audio_c8c8a73467.mp3' },
        'rock': { name: 'Energetic Rock 🎸', url: 'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3' },
        'chillout': { name: 'Ambient Chillout 🌊', url: 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3' },
        'party': { name: 'Club Party Beat 🔥', url: 'https://cdn.pixabay.com/download/audio/2022/01/18/audio_d0a13f69d2.mp3' }
    };

    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
        return () => {
            if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
            if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
        };
    }, []);

    const getParsedMusic = () => {
        if (!story?.music) return null;
        if (typeof story.music === 'object') return story.music;
        if (typeof story.music === 'string') {
            if (story.music.startsWith('{')) {
                try { return JSON.parse(story.music); } catch (e) {}
            }
            const match = MUSIC_CATALOG.find(m => m.id === story.music);
            if (match) return { ...match, startOffset: 0 };
            if (MUSIC_TRACKS[story.music]) {
                return { title: MUSIC_TRACKS[story.music].name, artist: 'Story Music', audioUrl: MUSIC_TRACKS[story.music].url, startOffset: 0 };
            }
        }
        return null;
    };

    const parsedMusic = getParsedMusic();

    // Handle Music Playback with Metadata Ready Listener
    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
        }

        if (parsedMusic && parsedMusic.audioUrl) {
            const audio = new Audio(parsedMusic.audioUrl);
            audio.volume = 0.8;
            audio.loop = true;
            audioRef.current = audio;

            const startOffset = parsedMusic.startOffset || 0;

            audio.ontimeupdate = () => {
                setAudioCurrentTime(audio.currentTime);
            };

            const handleReady = () => {
                try {
                    if (startOffset > 0 && audio.duration > startOffset) {
                        audio.currentTime = startOffset;
                    }
                } catch (e) {}
                if (!isPaused) {
                    audio.play()
                        .then(() => setIsAudioMuted(false))
                        .catch(e => {
                            console.log('Audio autoplay prevented:', e);
                            setIsAudioMuted(true);
                        });
                }
            };

            audio.addEventListener('canplay', handleReady);
            audio.addEventListener('loadeddata', handleReady);

            audio.play().then(() => {
                try {
                    if (startOffset > 0 && audio.duration > startOffset) {
                        audio.currentTime = startOffset;
                    }
                } catch (e) {}
                setIsAudioMuted(false);
            }).catch(e => {
                console.log('Audio play catch:', e);
                setIsAudioMuted(true);
            });

            return () => {
                audio.removeEventListener('canplay', handleReady);
                audio.removeEventListener('loadeddata', handleReady);
                audio.pause();
                audioRef.current = null;
            };
        }
    }, [story?.id, story?.music]);

    const modalBlocked = isPaused || isViewsOpen || isConfirmingDelete || Boolean(activeQuestionSticker) || showHighlightPrompt || isKeyboardOpen;

    // Handle Pause / Mute Toggle for Music and Video
    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.muted = isAudioMuted;
            if (modalBlocked || !isMediaReady) {
                audioRef.current.pause();
            } else {
                audioRef.current.play().catch(() => {});
            }
        }
        
        if (videoRef.current) {
            videoRef.current.muted = isAudioMuted || Boolean(parsedMusic?.audioUrl);
            if (modalBlocked) {
                videoRef.current.pause();
            } else {
                videoRef.current.play().catch(() => {});
            }
        }
    }, [modalBlocked, isAudioMuted, isMediaReady, parsedMusic?.audioUrl]);

    // Check cached images cleanly so instant-loaded images don't wait on spinner
    useEffect(() => {
        if (story?.type === 'video' || !story?.url) return;
        const imgEl = imgRef.current;
        if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
            setIsMediaReady(true);
        }
    }, [story?.id, story?.url, story?.type, mediaRetryKey]);

    // Auto-advance Timer for Images (7s normal photo, 15s cap when music is attached; pauses while buffering or modal overlay open)
    useEffect(() => {
        if (!story || story.type === 'video' || !isMediaReady || mediaError || modalBlocked) return;

        const totalDurationMs = parsedMusic?.audioUrl ? 15000 : 7000;
        const stepPct = (50 / totalDurationMs) * 100;

        const timer = setInterval(() => {
            setProgress(prev => (prev >= 100 ? 100 : Math.min(100, prev + stepPct)));
        }, 50);

        return () => clearInterval(timer);
    }, [currentIndex, queueIndex, story?.type, story?.id, Boolean(parsedMusic?.audioUrl), isMediaReady, mediaError, modalBlocked]);

    // Advanced Multi-Asset Preloader Engine (Pre-fetches +1 and +2 story assets across current user & next queue user)
    useEffect(() => {
        const candidates: any[] = [];
        for (const offset of [1, 2]) {
            if (storiesList[currentIndex + offset]) {
                candidates.push(storiesList[currentIndex + offset]);
            }
        }
        if (hasUserQueue && queueIndex + 1 < userQueue!.length && currentIndex >= storiesList.length - 1) {
            const nextUserStories = filterActiveStories(userQueue![queueIndex + 1]?.stories || []);
            if (nextUserStories[0]) candidates.push(nextUserStories[0]);
        }

        candidates.forEach(targetStory => {
            if (targetStory?.url) {
                if (targetStory.type === 'video') {
                    const video = document.createElement('video');
                    video.src = targetStory.url;
                    video.preload = 'metadata';
                } else {
                    const img = new Image();
                    img.src = targetStory.url;
                    if ('decode' in img) {
                        img.decode().catch(() => {});
                    }
                }
            }
        });
    }, [currentIndex, queueIndex, storiesList, hasUserQueue, userQueue]);

    // Track View when Story Changes
    useEffect(() => {
        if (!story || !story.id || !activeUser?.id) return;
        setIsViewsOpen(false);
        if (currentUser && !isOwner) {
            if (currentUserId) {
                if (!story.views) story.views = [];
                if (!story.views.some((v: any) => String(v.userId || v.user_id) === String(currentUserId))) {
                    story.views.push({
                        userId: currentUserId,
                        name: currentUser.full_name || currentUser.name || 'You',
                        photoUrl: currentUser.photoUrl || currentUser.avatar_url || '',
                        viewedAt: new Date().toISOString()
                    });
                }
            }
            if (onStoryViewed) {
                onStoryViewed(story.id, activeUser.id);
            }
            api.profile.trackStoryView(activeUser.id, story.id).catch(console.error);
        }
    }, [story?.id, activeUser?.id, currentUserId, isOwner]);

    const goToQueueUser = (nextIdx: number, slideIdx = 0) => {
        if (!hasUserQueue || nextIdx < 0 || nextIdx >= userQueue!.length) {
            onClose();
            return;
        }
        setQueueIndex(nextIdx);
        setCurrentIndex(slideIdx);
        setProgress(0);
        onQueueUserChange?.(nextIdx);
    };

    const goNext = () => {
        if (storiesList && storiesList.length > 0 && currentIndex < storiesList.length - 1) {
            setCurrentIndex((prev: number) => prev + 1);
            setProgress(0);
        } else if (hasUserQueue && queueIndex < userQueue!.length - 1) {
            goToQueueUser(queueIndex + 1, 0);
        } else {
            onClose();
        }
    };

    const goPrev = () => {
        if (currentIndex > 0) {
            setCurrentIndex((prev: number) => prev - 1);
            setProgress(0);
        } else if (hasUserQueue && queueIndex > 0) {
            const prevUserStories = filterActiveStories(queueOverrides[String(userQueue![queueIndex - 1]?.user?.id)] ?? userQueue![queueIndex - 1]?.stories ?? []);
            goToQueueUser(queueIndex - 1, Math.max(0, prevUserStories.length - 1));
        }
    };

    // Handle Story Completion
    useEffect(() => {
        if (progress >= 100) {
            goNext();
        }
    }, [progress]);

    // Desktop keyboard navigation (Escape, ArrowLeft, ArrowRight, Spacebar pause)
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
            if (tag === 'input' || tag === 'textarea') return;
            if (e.key === 'Escape') {
                onClose();
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                goNext();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                goPrev();
            } else if (e.key === ' ') {
                e.preventDefault();
                setIsPaused(p => !p);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [currentIndex, queueIndex, storiesList?.length, hasUserQueue, userQueue?.length]);

    if (!story) return null;

    const displayName = activeUser.name || activeUser.full_name || "User";
    const isAvatarBlurred = isProfilePhotoBlurred(activeUser, currentUser?.id || currentUser?.userId);
    const avatarUrl = isAvatarBlurred ? '/avatar-fallback.svg' : (getProfilePhotoUrl(activeUser) || `https://api.dicebear.com/7.x/avataaars/svg?seed=${activeUser.id || 'User'}`);

    const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button === 2) return;
        const target = e.target as HTMLElement;
        if (target.closest('button, input, textarea, [data-story-interactive="true"]')) return;
        if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
        touchMetaRef.current = {
            x: e.clientX,
            y: e.clientY,
            startTime: Date.now(),
            wasHolding: false,
            pointerId: e.pointerId
        };
        holdTimerRef.current = setTimeout(() => {
            touchMetaRef.current.wasHolding = true;
            setIsPaused(true);
            setIsHoldingClean(true);
        }, 180);
    };

    const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (touchMetaRef.current.pointerId !== e.pointerId) return;
        const dx = e.clientX - touchMetaRef.current.x;
        const dy = e.clientY - touchMetaRef.current.y;
        if (Math.hypot(dx, dy) > 12 && holdTimerRef.current) {
            clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
        }
        if (dy > 16 && Math.abs(dy) > Math.abs(dx) * 1.4 && !touchMetaRef.current.wasHolding) {
            setSwipeYOffset(Math.min(dy * 0.45, 140));
        }
    };

    const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (touchMetaRef.current.pointerId !== e.pointerId) return;
        if (holdTimerRef.current) {
            clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
        }
        setSwipeYOffset(0);
        const dx = e.clientX - touchMetaRef.current.x;
        const dy = e.clientY - touchMetaRef.current.y;
        const wasHolding = touchMetaRef.current.wasHolding;
        touchMetaRef.current.pointerId = null;

        if (wasHolding) {
            touchMetaRef.current.wasHolding = false;
            setIsHoldingClean(false);
            setIsPaused(false);
            return;
        }

        // Swipe Down -> Dismiss Story
        if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.25) {
            onClose();
            return;
        }
        // Swipe Up (Owner) -> Open Viewers Sheet
        if (dy < -70 && isOwner && Math.abs(dy) > Math.abs(dx) * 1.25) {
            setIsViewsOpen(true);
            return;
        }
        // Horizontal Swipe Left -> Next User in Queue
        if (dx < -55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
            if (hasUserQueue && queueIndex < userQueue!.length - 1) {
                goToQueueUser(queueIndex + 1, 0);
            } else {
                goNext();
            }
            return;
        }
        // Horizontal Swipe Right -> Previous User in Queue
        if (dx > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
            if (hasUserQueue && queueIndex > 0) {
                const prevUserStories = filterActiveStories(queueOverrides[String(userQueue![queueIndex - 1]?.user?.id)] ?? userQueue![queueIndex - 1]?.stories ?? []);
                goToQueueUser(queueIndex - 1, Math.max(0, prevUserStories.length - 1));
            } else {
                goPrev();
            }
            return;
        }

        // Quick Tap vs Double Tap (for Like)
        if (Math.hypot(dx, dy) <= 14) {
            const rect = stageRef.current?.getBoundingClientRect();
            const relX = rect && rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
            const now = Date.now();
            if (now - lastTapRef.current.time < 260 && relX >= 0.18 && relX <= 0.85) {
                if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
                lastTapRef.current = { time: 0, relX };
                const heartId = now + Math.random();
                setDoubleTapHearts(prev => [...prev, { id: heartId, x: relX * 100, y: 45 }]);
                setTimeout(() => setDoubleTapHearts(prev => prev.filter(h => h.id !== heartId)), 950);
                if (!isOwner) {
                    handleLikeStory(true);
                }
                return;
            }
            lastTapRef.current = { time: now, relX };
            if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
            tapTimerRef.current = setTimeout(() => {
                if (relX < 0.30) goPrev();
                else goNext();
            }, 190);
        }
    };

    const handleStagePointerCancel = () => {
        if (holdTimerRef.current) {
            clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
        }
        setSwipeYOffset(0);
        touchMetaRef.current.pointerId = null;
        touchMetaRef.current.wasHolding = false;
        setIsHoldingClean(false);
        setIsPaused(false);
    };

    const modalMarkup = (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={isOwner ? 'Your story' : `${displayName}'s story`}
            style={isViewportMobile && isKeyboardOpen && viewportHeight > 0 ? { height: viewportHeight, top: viewportTop, bottom: 'auto', maxHeight: `${viewportHeight}px` } : undefined}
            className="fixed inset-0 z-[99990] bg-black w-full h-[100dvh] max-h-[100dvh] flex flex-col justify-between overflow-hidden select-none animate-in fade-in duration-200"
            onClick={() => {
                if (audioRef.current && audioRef.current.paused && !modalBlocked && isMediaReady) {
                    audioRef.current.play().catch(() => {});
                }
            }}
        >
            {/* Gradient Background Overlay */}
            <div className={`absolute inset-0 bg-gradient-to-b from-black/75 via-transparent to-black/80 pointer-events-none z-10 transition-opacity duration-200 ${isHoldingClean ? 'opacity-0' : 'opacity-100'}`}></div>

            {/* Story Container */}
            <div
                ref={stageRef}
                style={swipeYOffset > 0 ? { transform: `translateY(${swipeYOffset}px) scale(${Math.max(0.9, 1 - swipeYOffset / 900)})`, transition: 'none' } : { transition: 'transform 200ms ease-out' }}
                className="relative w-full h-full flex-1 flex flex-col justify-between overflow-hidden touch-none"
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerCancel}
            >
                {/* Progress Bars - Instagram Style (tracks storiesList cleanly) */}
                <div className={`absolute top-[max(0.75rem,calc(env(safe-area-inset-top,0px)+0.5rem))] left-3 right-3 flex gap-1.5 z-30 transition-opacity duration-200 ${isHoldingClean ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                    {storiesList.map((s: any, idx: number) => (
                        <div key={s.id || idx} className="h-1 flex-1 bg-white/30 rounded-full overflow-hidden backdrop-blur-sm">
                            <div
                                className="h-full bg-white rounded-full transition-all ease-linear"
                                style={{
                                    width: idx === currentIndex ? `${progress}%` : idx < currentIndex ? '100%' : '0%',
                                    transitionDuration: idx === currentIndex ? '50ms' : '0ms'
                                }}
                            />
                        </div>
                    ))}
                </div>

                {/* Header */}
                <div className={`absolute top-[max(2rem,calc(env(safe-area-inset-top,0px)+1.5rem))] left-4 right-4 flex items-center justify-between z-30 transition-opacity duration-200 ${isHoldingClean ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                    {(() => {
                        const isOnline = Boolean((activeUser as any)?.isOnline || (Array.isArray(onlineUsers) && ((activeUser.id && onlineUsers.includes(activeUser.id)) || ((activeUser as any).userId && onlineUsers.includes((activeUser as any).userId)))));
                        return (
                            <div 
                                className={`flex items-center gap-3 ${onViewProfile && !isOwner ? 'cursor-pointer hover:opacity-90 active:scale-95 transition-all group/header' : ''}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (onViewProfile && !isOwner) {
                                        setIsPaused(true);
                                        onViewProfile(activeUser.id, activeUser.name || activeUser.full_name, isAvatarBlurred ? '/avatar-fallback.svg' : (activeUser.photoUrl || activeUser.avatar_url));
                                    }
                                }}
                            >
                                <div className="relative">
                                    <img
                                        src={avatarUrl}
                                        className={`w-11 h-11 rounded-full border-2 border-white shadow-lg object-cover ${isAvatarBlurred ? 'blur-md' : ''}`}
                                        alt={displayName}
                                        onError={(e) => {
                                            const target = e.target as HTMLImageElement;
                                            target.onerror = null;
                                            target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(displayName || 'User')}`;
                                        }}
                                    />
                                    {isOnline && (
                                        <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-green-500 rounded-full border-2 border-black animate-pulse" title="Online"></div>
                                    )}
                                </div>
                                <div className="text-white text-left">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-bold text-sm drop-shadow-md block group-hover/header:underline">{displayName}</span>
                                        {isStoryHighlight(story) && (
                                            <span className="inline-flex items-center gap-0.5 bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-full shadow-sm">
                                                ⭐ {story.highlightTitle || 'Highlight'}
                                            </span>
                                        )}
                                        {story.audience === 'connections' && (
                                            <span className="inline-flex items-center gap-0.5 bg-emerald-500/85 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-full shadow-sm">
                                                💚 Connections
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1 text-xs text-white/70">
                                        <span>{story.createdAt ? new Date(story.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                                        <span>•</span>
                                        <span>{currentIndex + 1}/{storiesList.length}</span>
                                        {hasUserQueue && userQueue!.length > 1 && (
                                            <span className="text-white/45 ml-1">({queueIndex + 1}/{userQueue!.length})</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
                    <div className="flex items-center gap-2">
                        {(parsedMusic || story.type === 'video') && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    const nextMuteState = !isAudioMuted;
                                    setIsAudioMuted(nextMuteState);
                                    if (audioRef.current) {
                                        audioRef.current.muted = nextMuteState;
                                        if (nextMuteState) audioRef.current.pause();
                                        else if (!modalBlocked) audioRef.current.play().catch(() => {});
                                    }
                                    if (videoRef.current) {
                                        videoRef.current.muted = nextMuteState || Boolean(parsedMusic?.audioUrl);
                                    }
                                }}
                                className={`p-2.5 rounded-full text-white backdrop-blur-md transition-all flex items-center justify-center cursor-pointer ${
                                    isAudioMuted ? 'bg-rose-500/80' : 'bg-white/20 hover:bg-white/30'
                                }`}
                                title={isAudioMuted ? "Unmute sound" : "Mute sound"}
                            >
                                {isAudioMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                            </button>
                        )}
                        {isOwner && (
                            <>
                                <button
                                    type="button"
                                    onClick={async (e) => {
                                        e.stopPropagation();
                                        if (isHighlighted) {
                                            try {
                                                const res = await api.profile.toggleStoryHighlight(story.id);
                                                if (res?.success) {
                                                    setIsHighlighted(res.isHighlight);
                                                    story.isHighlight = res.isHighlight;
                                                    if (onHighlightToggle) {
                                                        onHighlightToggle(story.id, res.isHighlight);
                                                    }
                                                    toast.success('Removed from Highlights');
                                                }
                                            } catch (err: any) {
                                                toast.error(err.message || 'Failed to update highlight');
                                            }
                                        } else {
                                            setHighlightTitleInput(story.highlightTitle || '');
                                            setShowHighlightPrompt(true);
                                        }
                                    }}
                                    className={`p-2.5 rounded-full backdrop-blur-md transition-all cursor-pointer ${
                                        isHighlighted ? 'bg-amber-400 text-black shadow-[0_0_15px_rgba(251,191,36,0.6)]' : 'bg-white/10 hover:bg-white/20 text-white'
                                    }`}
                                    title={isHighlighted ? "Remove from Highlights" : "Save to Profile Highlights ⭐"}
                                >
                                    <Star size={18} fill={isHighlighted ? 'currentColor' : 'none'} />
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setIsConfirmingDelete(true);
                                    }}
                                    className="p-2.5 bg-red-500/20 hover:bg-red-500/40 rounded-full text-white backdrop-blur-sm transition-colors cursor-pointer"
                                    title="Delete Story"
                                >
                                    <Trash2 size={18} />
                                </button>
                            </>
                        )}
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onClose(); }}
                            className="p-2.5 bg-white/10 hover:bg-white/20 rounded-full text-white backdrop-blur-sm transition-colors cursor-pointer"
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* Floating Music Badge */}
                {parsedMusic && !parsedMusic.hideSticker && (
                    <div className={`absolute top-[max(5.5rem,calc(env(safe-area-inset-top,0px)+5rem))] left-4 z-30 pointer-events-none transition-opacity duration-200 ${isHoldingClean ? 'opacity-0' : 'opacity-100'}`}>
                        <StoryMusicSticker music={parsedMusic} isPlaying={!modalBlocked && !isAudioMuted && isMediaReady} />
                    </div>
                )}

                {/* Story Content & Fullscreen Media */}
                <div className="absolute inset-0 w-full h-full flex items-center justify-center overflow-hidden bg-black">
                    {/* Ambient Blurred Background */}
                    {story.url && story.type !== 'video' && (
                        <div
                            className="absolute inset-0 bg-cover bg-center blur-3xl opacity-45 scale-110 pointer-events-none transition-all duration-500"
                            style={{ backgroundImage: `url(${story.url})` }}
                        />
                    )}

                    {/* Loading / Error State */}
                    {!isMediaReady && !mediaError && (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 pointer-events-none">
                            <Loader2 className="w-9 h-9 text-white/80 animate-spin" />
                        </div>
                    )}
                    {mediaError && (
                        <div className="relative z-30 flex flex-col items-center justify-center gap-3 p-6 text-center bg-black/70 rounded-2xl border border-white/15">
                            <p className="text-sm font-semibold text-white">Couldn&apos;t load this story media</p>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setMediaError(false);
                                        setIsMediaReady(false);
                                        setMediaRetryKey(k => k + 1);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-black text-xs font-bold cursor-pointer"
                                >
                                    <RefreshCw size={13} /> Retry
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); goNext(); }}
                                    className="px-4 py-2 rounded-full bg-white/15 text-white text-xs font-bold cursor-pointer"
                                >
                                    Skip
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Centered Media Container */}
                    {!mediaError && (
                        <div className="relative w-full max-w-[500px] h-full flex items-center justify-center px-1 sm:px-4 pt-[max(4.5rem,calc(env(safe-area-inset-top,0px)+3.8rem))] pb-[max(5.5rem,calc(env(safe-area-inset-bottom,0px)+4.8rem))]">
                            {story.type === 'video' ? (
                                <video
                                    key={`${story.id}-${mediaRetryKey}`}
                                    ref={videoRef}
                                    src={story.url}
                                    className={`max-w-full max-h-full object-contain select-none shadow-2xl transition-opacity duration-200 ${isMediaReady ? 'opacity-100' : 'opacity-0'}`}
                                    autoPlay
                                    playsInline
                                    muted={isAudioMuted || Boolean(parsedMusic?.audioUrl)}
                                    onLoadedData={() => setIsMediaReady(true)}
                                    onCanPlay={() => setIsMediaReady(true)}
                                    onError={() => setMediaError(true)}
                                    onTimeUpdate={(e) => {
                                        const t = e.currentTarget.currentTime;
                                        const d = e.currentTarget.duration;
                                        if (d > 0) setProgress((t / d) * 100);
                                    }}
                                    onEnded={() => {
                                        setProgress(100);
                                    }}
                                />
                            ) : (
                                <img
                                    key={`${story.id}-${mediaRetryKey}`}
                                    ref={imgRef}
                                    src={story.url}
                                    onLoad={() => setIsMediaReady(true)}
                                    onError={() => setMediaError(true)}
                                    className={`max-w-full max-h-full object-contain select-none shadow-2xl transition-opacity duration-200 ${isMediaReady ? 'opacity-100' : 'opacity-0'}`}
                                    alt="Story"
                                />
                            )}
                        </div>
                    )}
                    
                    {/* Dynamic Text Overlays for Video Stories (Images have text burned in) */}
                    {story.texts && Array.isArray(story.texts) && story.texts.map((t: any, i: number) => (
                        <div
                            key={i}
                            className="absolute top-1/2 left-1/2 pointer-events-none"
                            style={{
                                zIndex: 20,
                                transform: typeof t.nx === 'number' && typeof t.ny === 'number'
                                    ? `translate(calc(${t.nx}vw), calc(${t.ny}vh))`
                                    : `translate(${t.x}px, ${t.y}px)`
                            }}
                        >
                            <div 
                                style={{ 
                                    transform: 'translate(-50%, -50%)',
                                    color: t.bgStyle === 'highlight' ? (t.color === 'white' ? 'black' : 'white') : t.color,
                                    backgroundColor: t.bgStyle === 'highlight' ? t.color : 'transparent',
                                    textShadow: t.bgStyle === 'neon' ? `0 0 10px ${t.color}, 0 0 20px ${t.color}, 0 0 30px ${t.color}` : (t.bgStyle === 'plain' ? '0px 2px 15px rgba(0,0,0,0.8)' : 'none'),
                                    fontSize: `clamp(${1.5 * t.scale}rem, ${6 * t.scale}vw, ${3 * t.scale}rem)`,
                                    fontFamily: t.fontFamily,
                                    fontWeight: 'bold',
                                    whiteSpace: 'pre-wrap',
                                    padding: t.bgStyle === 'highlight' ? '10px 20px' : '0',
                                    borderRadius: t.bgStyle === 'highlight' ? '12px' : '0',
                                    textAlign: 'center'
                                }}
                            >
                                {t.text}
                            </div>
                        </div>
                    ))}

                    {/* Dynamic Sticker & Interactive Overlays */}
                    {story.stickers && Array.isArray(story.stickers) && story.stickers.map((s: any, i: number) => {
                        const stickerKey = String(s.id || i);
                        const mySliderVote = sliderVotes[stickerKey];
                        const sliderAvg = (() => {
                            const votes = stickerResponsesList.filter((r: any) => String(r.stickerId) === stickerKey && r.stickerType === 'slider');
                            if (votes.length === 0) return mySliderVote ?? 75;
                            const sum = votes.reduce((acc: number, r: any) => acc + (Number(r.value) || 0), 0);
                            return Math.round(sum / votes.length);
                        })();
                        const isInteractive = !isOwner && (s.type === 'question' || s.type === 'slider' || s.type === 'mention' || s.type === 'location' || s.type === 'hashtag' || s.type === 'addyours');

                        return (
                        <div
                            key={stickerKey}
                            data-story-interactive={isInteractive ? 'true' : undefined}
                            className={`absolute top-1/2 left-1/2 ${isInteractive ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'}`}
                            style={{
                                zIndex: 25,
                                transform: typeof s.nx === 'number' && typeof s.ny === 'number'
                                    ? `translate(calc(${s.nx}vw), calc(${s.ny}vh))`
                                    : `translate(${s.x}px, ${s.y}px)`
                            }}
                            onClick={(e) => {
                                if (!isInteractive) return;
                                e.stopPropagation();
                                if (s.type === 'question') {
                                    setActiveQuestionSticker(s);
                                    setQuestionAnswer('');
                                } else if (s.type === 'location') {
                                    toast.info(`📍 Location: ${s.content}`);
                                } else if (s.type === 'mention') {
                                    toast.info(`🏷️ Mentioned ${s.content}`);
                                } else if (s.type === 'hashtag') {
                                    toast.info(`#${s.content.replace('#', '')}`);
                                } else if (s.type === 'addyours') {
                                    toast.info(`Add your own "${s.content}" moment from the story creator!`);
                                }
                            }}
                        >
                            <div style={{ transform: `translate(-50%, -50%) scale(${s.scale || 1})`, transformOrigin: 'center center' }}>
                                {/* Transparent GIPHY / Image Sticker */}
                                {(s.type === 'giphy' || s.type === 'image') && s.imageUrl && (
                                    <img 
                                        src={s.imageUrl} 
                                        alt={s.content} 
                                        className="max-w-[180px] max-h-[180px] object-contain filter drop-shadow-[0_6px_16px_rgba(0,0,0,0.6)]"
                                        onError={(e) => {
                                            const target = e.target as HTMLImageElement;
                                            target.onerror = null;
                                            target.src = 'https://media.giphy.com/media/l4KibW1bB5Fq4uPf2/giphy.gif';
                                        }}
                                    />
                                )}

                                {/* Aesthetic Calligraphy / Hand-Drawn Quote Sticker */}
                                {s.type === 'aesthetic_text' && (
                                    <div className={`text-2xl font-bold ${s.textColor || 'text-white'} ${s.extraData?.font || 'font-serif'} ${s.extraData?.style || 'normal'} drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)] tracking-wide whitespace-nowrap`}>
                                        {s.content}
                                    </div>
                                )}

                                {/* Pure Emoji */}
                                {s.type === 'emoji' && (
                                    <div 
                                        style={{ 
                                            fontSize: '3.5rem',
                                            filter: 'drop-shadow(0px 6px 14px rgba(0,0,0,0.6))',
                                            lineHeight: 1
                                        }}
                                    >
                                        {s.content}
                                    </div>
                                )}

                                {/* 📍 Location Sticker */}
                                {s.type === 'location' && (
                                    <div className="bg-white text-[#e1306c] px-4 py-2 rounded-full font-black text-sm flex items-center gap-2 shadow-2xl border border-pink-100 whitespace-nowrap">
                                        <MapPin size={18} fill="currentColor" />
                                        <span className="tracking-wide uppercase">{s.content}</span>
                                    </div>
                                )}

                                {/* 💬 Question Box Widget (interactive) */}
                                {s.type === 'question' && (
                                    <div className="w-[240px] rounded-2xl overflow-hidden shadow-2xl border border-white/30 whitespace-normal">
                                        <div className={`bg-gradient-to-r ${s.bgColor || 'from-[#833ab4] via-[#fd1d1d] to-[#fcb045]'} p-3 text-white font-extrabold text-xs text-center flex flex-col items-center gap-1`}>
                                            <MessageSquareText size={18} />
                                            <span>{s.content}</span>
                                        </div>
                                        <div className="bg-white p-2.5 text-center text-gray-500 text-[11px] font-semibold">
                                            {answeredStickerIds[stickerKey] ? '✓ Response sent!' : (s.subtext || (isOwner ? 'View answers below' : 'Tap to answer...'))}
                                        </div>
                                    </div>
                                )}

                                {/* 😍 Emoji Reaction Slider Widget (interactive) */}
                                {s.type === 'slider' && (
                                    <div
                                        className="w-[240px] bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 p-3 rounded-2xl text-white shadow-2xl border border-white/30 flex flex-col gap-2"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <div className="font-extrabold text-xs text-center flex items-center justify-center gap-1.5">
                                            <span>{s.content}</span>
                                            {typeof mySliderVote === 'number' && <span className="text-[10px] bg-black/30 px-1.5 py-0.5 rounded-full">{mySliderVote}%</span>}
                                        </div>
                                        <input
                                            type="range"
                                            min={0}
                                            max={100}
                                            value={mySliderVote ?? sliderAvg}
                                            disabled={isOwner}
                                            onChange={(e) => {
                                                const v = Number(e.target.value);
                                                setSliderVotes(prev => ({ ...prev, [stickerKey]: v }));
                                            }}
                                            onPointerUp={async (e) => {
                                                if (isOwner || !story?.id || !activeUser?.id) return;
                                                const v = Number((e.target as HTMLInputElement).value);
                                                try {
                                                    await api.profile.respondToStorySticker(activeUser.id, story.id, {
                                                        stickerId: stickerKey,
                                                        stickerType: 'slider',
                                                        value: String(v)
                                                    });
                                                    toast.success(`Voted ${v}% ${s.extraData?.emoji || '😍'}`);
                                                } catch (_) {}
                                            }}
                                            className="w-full accent-white h-2 rounded-full cursor-pointer"
                                        />
                                    </div>
                                )}

                                {/* ⏳ Countdown Widget */}
                                {s.type === 'countdown' && (
                                    <div className="w-[240px] bg-[#1a1a24] text-white p-3 rounded-2xl border border-white/30 shadow-2xl flex flex-col items-center gap-2">
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-pink-400">
                                            <Hourglass size={14} className="animate-spin" />
                                            <span>{s.content}</span>
                                        </div>
                                        <div className="flex gap-2 text-center">
                                            <div className="bg-white/10 px-2 py-1 rounded-lg">
                                                <div className="font-extrabold text-xs text-white">{s.extraData?.days || '02'}</div>
                                                <div className="text-[8px] text-white/50">DAYS</div>
                                            </div>
                                            <div className="text-white/40 self-center font-bold text-xs">:</div>
                                            <div className="bg-white/10 px-2 py-1 rounded-lg">
                                                <div className="font-extrabold text-xs text-white">{s.extraData?.hours || '14'}</div>
                                                <div className="text-[8px] text-white/50">HRS</div>
                                            </div>
                                            <div className="text-white/40 self-center font-bold text-xs">:</div>
                                            <div className="bg-white/10 px-2 py-1 rounded-lg">
                                                <div className="font-extrabold text-xs text-white">{s.extraData?.mins || '35'}</div>
                                                <div className="text-[8px] text-white/50">MINS</div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* 📸 Add Yours Widget */}
                                {s.type === 'addyours' && (
                                    <div className="bg-black/70 backdrop-blur-xl border border-white/40 text-white px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-2.5 whitespace-nowrap">
                                        <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-yellow-400 via-rose-500 to-purple-600 flex items-center justify-center text-white">
                                            <Camera size={16} />
                                        </div>
                                        <div className="text-left">
                                            <div className="font-extrabold text-xs">{s.content}</div>
                                            <div className="text-[10px] text-white/60">{s.subtext}</div>
                                        </div>
                                    </div>
                                )}

                                {/* 🏷️ Mention Sticker */}
                                {s.type === 'mention' && (
                                    <div className={`bg-gradient-to-r ${s.bgColor || 'from-pink-500 to-rose-600'} text-white px-4 py-2 rounded-xl font-extrabold text-sm shadow-2xl flex items-center gap-1 border border-white/20 whitespace-nowrap`}>
                                        <AtSign size={16} />
                                        <span>{s.content.replace('@', '')}</span>
                                    </div>
                                )}

                                {/* # Hashtag Sticker */}
                                {s.type === 'hashtag' && (
                                    <div className="bg-[#262626] text-white px-4 py-2 rounded-xl font-black text-sm shadow-2xl border border-white/30 flex items-center gap-1 whitespace-nowrap">
                                        <Hash size={16} className="text-pink-500" />
                                        <span>{s.content.replace('#', '')}</span>
                                    </div>
                                )}

                                {/* ⏰ Time Stamp */}
                                {s.type === 'time' && (
                                    <div className="bg-black/70 backdrop-blur-md text-white px-4 py-2 rounded-xl font-mono font-black text-lg shadow-2xl border border-white/30 flex items-center gap-2 whitespace-nowrap">
                                        <Clock size={18} className="text-amber-400" />
                                        <span>{s.content}</span>
                                    </div>
                                )}

                                {/* Badge / Fallback */}
                                {s.type === 'badge' && (
                                    <div 
                                        className={`p-3 px-5 rounded-2xl shadow-2xl ${s.bgColor || 'bg-pink-500'} ${s.textColor || 'text-white'} font-bold border border-white/30 flex flex-col justify-center items-center text-center whitespace-nowrap`}
                                    >
                                        <span className="text-sm font-extrabold tracking-wide drop-shadow-md">{s.content}</span>
                                        {s.subtext && (
                                            <span className="text-[10px] opacity-80 font-medium tracking-widest uppercase mt-0.5 drop-shadow-sm">
                                                {s.subtext}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                        );
                    })}
                </div>

                {/* Desktop Side Chevron Controls (explicit buttons; mobile uses stage pointer gestures) */}
                {(currentIndex > 0 || (hasUserQueue && queueIndex > 0)) && !isHoldingClean && (
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); goPrev(); }}
                        aria-label="Previous story"
                        className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-sm border border-white/15 items-center justify-center text-white transition-all cursor-pointer"
                    >
                        <ChevronLeft size={22} />
                    </button>
                )}
                {(currentIndex < storiesList.length - 1 || (hasUserQueue && queueIndex < userQueue!.length - 1)) && !isHoldingClean && (
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); goNext(); }}
                        aria-label="Next story"
                        className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-sm border border-white/15 items-center justify-center text-white transition-all cursor-pointer"
                    >
                        <ChevronRight size={22} />
                    </button>
                )}

                {/* Double-Tap Heart Burst & Flying Emoji Micro-Animations Container */}
                <div className="absolute inset-0 pointer-events-none z-50 overflow-hidden">
                    {doubleTapHearts.map(h => (
                        <div
                            key={h.id}
                            className="absolute -translate-x-1/2 -translate-y-1/2 animate-ping"
                            style={{ left: `${h.x}%`, top: `${h.y}%`, animationDuration: '650ms' }}
                        >
                            <Heart size={84} className="text-rose-500 fill-rose-500 drop-shadow-[0_0_24px_rgba(244,63,94,0.85)]" />
                        </div>
                    ))}
                    {flyingReactions.map(r => (
                        <div
                            key={r.id}
                            className="absolute bottom-24 text-4xl animate-bounce drop-shadow-[0_0_15px_rgba(255,255,255,0.9)] transition-all duration-1000 ease-out"
                            style={{
                                left: `${r.left}%`,
                                transform: 'translateY(-120px) scale(1.4)',
                                opacity: 0.95
                            }}
                        >
                            {r.emoji}
                        </div>
                    ))}
                </div>

                {/* Bottom Actions (for other users' stories) */}
                {!isOwner && (
                    <div 
                        className={`absolute ${isKeyboardOpen ? 'bottom-3' : 'bottom-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+0.75rem))]'} left-4 right-4 z-30 transition-opacity duration-200 ${isHoldingClean ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onTouchEnd={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onMouseUp={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Quick Story Emoji Reactions (revealed on focus or SmilePlus toggle) */}
                        {showReactionsBar && (
                            <div className="flex items-center justify-center gap-3 mb-2.5 animate-in fade-in slide-in-from-bottom-2 duration-150">
                                {['❤️', '🔥', '😍', '😂', '😮', '👏'].map(emoji => (
                                    <button
                                        key={emoji}
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            triggerReaction(emoji);
                                        }}
                                        className="w-10 h-10 rounded-full bg-black/70 hover:bg-white/25 backdrop-blur-md flex items-center justify-center text-xl hover:scale-125 active:scale-95 transition-all shadow-lg border border-white/15 cursor-pointer"
                                    >
                                        {emoji}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="flex items-center gap-2 sm:gap-2.5">
                            <button
                                type="button"
                                onClick={() => setShowReactionsBar(v => !v)}
                                className={`p-3 backdrop-blur-md rounded-full transition-all border cursor-pointer shrink-0 ${showReactionsBar ? 'bg-white/25 border-white/40 text-amber-300' : 'bg-white/10 border-white/15 text-white hover:bg-white/20'}`}
                                title="Quick React"
                            >
                                <SmilePlus size={19} />
                            </button>
                            <input
                                type="text"
                                enterKeyHint="send"
                                autoComplete="off"
                                autoCorrect="on"
                                autoCapitalize="sentences"
                                spellCheck={true}
                                placeholder={`Reply to ${displayName}...`}
                                value={replyText}
                                onChange={(e) => setReplyText(e.target.value)}
                                className="flex-1 min-w-0 bg-white/10 backdrop-blur-md text-white placeholder-white/60 px-4 py-2.5 sm:py-3 rounded-full border border-white/20 focus:outline-none focus:border-white/50 text-base sm:text-sm"
                                onClick={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onTouchStart={(e) => e.stopPropagation()}
                                onFocus={() => { setIsPaused(true); setShowReactionsBar(true); }}
                                onBlur={() => setIsPaused(false)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && replyText.trim()) {
                                        handleSendReply();
                                    }
                                }}
                            />
                            <button
                                type="button"
                                className={`p-3 backdrop-blur-md rounded-full transition-all shrink-0 cursor-pointer ${isLiked ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30' : 'bg-white/10 text-white hover:bg-white/20 border border-white/15'}`}
                                onClick={() => handleLikeStory()}
                                title={isLiked ? 'Unlike story' : 'Like story'}
                            >
                                <Heart size={19} fill={isLiked ? 'currentColor' : 'none'} />
                            </button>
                            {replyText.trim() ? (
                                <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    className="p-3 bg-gradient-to-r from-indigo-500 to-purple-600 rounded-full text-white hover:opacity-90 transition-opacity disabled:opacity-50 shrink-0 cursor-pointer"
                                    onClick={handleSendReply}
                                    disabled={isSending}
                                    title="Send Reply"
                                >
                                    <Send size={19} />
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className="p-3 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 border border-white/15 transition-colors shrink-0 cursor-pointer"
                                    onClick={async () => {
                                        const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://www.lifepartnerai.in'}/profile/${activeUser.id}`;
                                        if (typeof navigator !== 'undefined' && navigator.share) {
                                            try {
                                                await navigator.share({
                                                    title: `${displayName}'s Moment on LifePartner AI`,
                                                    url: shareUrl
                                                });
                                                return;
                                            } catch {}
                                        }
                                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                            navigator.clipboard.writeText(shareUrl);
                                            toast.success('Profile story link copied!');
                                        }
                                    }}
                                    title="Share profile link"
                                >
                                    <Share2 size={18} />
                                </button>
                            )}
                        </div>
                        {/* Feedback Toast */}
                        {isSending && (
                            <div className="absolute bottom-16 left-1/2 -translate-x-1/2 bg-white/20 backdrop-blur-md text-white text-sm px-4 py-2 rounded-full">
                                Sending...
                            </div>
                        )}
                    </div>
                )}

                {/* Bottom Actions (for own stories) */}
                {isOwner && (
                    <div className={`absolute bottom-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+0.75rem))] left-4 right-4 z-30 flex justify-between items-center gap-3 transition-opacity duration-200 ${isHoldingClean ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                        {/* Expiry / Permanent Highlight Badge */}
                        {isStoryHighlight(story) ? (
                            <div className="flex items-center gap-1.5 bg-gradient-to-r from-amber-500/20 via-yellow-500/20 to-amber-600/20 backdrop-blur-md text-amber-300 px-4 py-2 rounded-full border border-amber-400/40 text-xs font-bold shadow-lg">
                                <span>⭐</span>
                                <span>Permanent Highlight</span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-1.5 bg-black/50 backdrop-blur-md text-white/80 px-4 py-2.5 rounded-full border border-white/10 text-xs font-semibold shadow-lg">
                                <span>⏳</span>
                                <span>
                                    {(() => {
                                        const exp = (story as any).expiresAt;
                                        if (!exp) return 'Expires in 24h';
                                        const ms = new Date(exp).getTime() - Date.now();
                                        if (ms <= 0) return 'Expired';
                                        const h = Math.floor(ms / 3600000);
                                        const m = Math.floor((ms % 3600000) / 60000);
                                        return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
                                    })()}
                                </span>
                            </div>
                        )}

                        {/* Views Button */}
                        <button 
                            onClick={(e) => { e.stopPropagation(); setIsViewsOpen(true); }}
                            className="flex items-center gap-2 bg-black/50 backdrop-blur-md text-white px-5 py-2.5 rounded-full hover:bg-black/70 transition-all border border-white/10 shadow-lg"
                        >
                            <Eye size={18} />
                            <span className="font-bold text-sm">{viewsList?.length || 0} views</span>
                        </button>
                    </div>
                )}
            </div>

            {/* Viewers + Likes + Reactions Panel Overlay */}
            {isViewsOpen && (
                <div 
                    className="absolute inset-x-0 bottom-0 h-[62%] bg-black/95 backdrop-blur-xl rounded-t-3xl z-[1200] flex flex-col animate-in slide-in-from-bottom-full border-t border-white/10 pb-[env(safe-area-inset-bottom,0px)]"
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                >
                    <div className="flex justify-between items-center p-5 border-b border-white/10">
                        <div className="flex items-center gap-3 text-white flex-wrap">
                            <Eye size={20} />
                            <h3 className="font-bold">Viewers</h3>
                            <span className="bg-white/20 px-2 py-0.5 rounded-full text-xs font-bold">{viewsList?.length || 0} 👁️</span>
                            {localLikes > 0 && (
                                <span className="bg-pink-500/30 px-2 py-0.5 rounded-full text-xs font-bold text-pink-300">
                                    {localLikes} ❤️
                                </span>
                            )}
                            {reactionsList.length > 0 && (
                                <span className="bg-amber-500/25 px-2 py-0.5 rounded-full text-xs font-bold text-amber-200">
                                    {reactionsList.length} ✨
                                </span>
                            )}
                        </div>
                        <button onClick={() => setIsViewsOpen(false)} className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors cursor-pointer">
                            <X size={18} />
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 no-scrollbar">
                        {stickerResponsesList.filter((r: any) => r.stickerType === 'question').length > 0 && (
                            <div className="space-y-2 pb-2 border-b border-white/10">
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">💬 Q&amp;A Responses</p>
                                {stickerResponsesList.filter((r: any) => r.stickerType === 'question').map((resp: any, rIdx: number) => (
                                    <div key={resp.id || rIdx} className="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-start gap-3">
                                        <img
                                            src={isProfilePhotoBlurred(resp, currentUserId) ? '/avatar-fallback.svg' : (resp.photoUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(resp.name || 'M')}`)}
                                            className="w-8 h-8 rounded-full object-cover shrink-0"
                                            alt=""
                                        />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-xs font-bold text-white/90">{resp.name || 'Member'}</p>
                                            <p className="text-sm text-amber-200 break-words mt-0.5">&ldquo;{resp.value}&rdquo;</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                        {(() => {
                            const mergedMap = new Map<string, any>();
                            for (const v of viewsList) {
                                const id = String(v.userId || v.user_id || v.name || Math.random());
                                mergedMap.set(id, { ...v, userId: v.userId || v.user_id });
                            }
                            for (const l of likesList) {
                                const id = String(l.userId || l.user_id || l.name);
                                const prev = mergedMap.get(id) || { userId: l.userId, name: l.name, photoUrl: l.photoUrl, isBlurred: l.isBlurred, viewedAt: l.likedAt };
                                mergedMap.set(id, { ...prev, hasLiked: true });
                            }
                            for (const r of reactionsList) {
                                const id = String(r.userId || r.user_id || r.name);
                                const prev = mergedMap.get(id) || { userId: r.userId, name: r.name, photoUrl: r.photoUrl, isBlurred: r.isBlurred, viewedAt: r.reactedAt };
                                mergedMap.set(id, { ...prev, reactionEmoji: r.emoji });
                            }
                            const rows = Array.from(mergedMap.values()).sort((a, b) => {
                                const aBoost = (a.hasLiked ? 2 : 0) + (a.reactionEmoji ? 1 : 0);
                                const bBoost = (b.hasLiked ? 2 : 0) + (b.reactionEmoji ? 1 : 0);
                                if (bBoost !== aBoost) return bBoost - aBoost;
                                return (new Date(b.viewedAt || 0).getTime() || 0) - (new Date(a.viewedAt || 0).getTime() || 0);
                            });

                            if (rows.length === 0) {
                                return (
                                    <div className="flex flex-col items-center justify-center mt-16 gap-4 text-center">
                                        <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center">
                                            <Eye size={28} className="text-white/40" />
                                        </div>
                                        <div>
                                            <p className="text-white font-semibold">No views yet</p>
                                            <p className="text-white/40 text-sm mt-1">Be patient — people are watching! 👀</p>
                                        </div>
                                    </div>
                                );
                            }

                            return rows.map((viewer: any, idx: number) => {
                                const relTime = (() => {
                                    const ms = Date.now() - new Date(viewer.viewedAt || Date.now()).getTime();
                                    const m = Math.floor(ms / 60000);
                                    const h = Math.floor(m / 60);
                                    const d = Math.floor(h / 24);
                                    if (d > 0) return `${d}d ago`;
                                    if (h > 0) return `${h}h ago`;
                                    if (m > 0) return `${m}m ago`;
                                    return 'Just now';
                                })();
                                const exactTime = viewer.viewedAt ? new Date(viewer.viewedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                                const viewerBlurred = isProfilePhotoBlurred(viewer, currentUserId);

                                return (
                                    <div 
                                        key={viewer.userId || idx} 
                                        className="flex items-center gap-3 p-2 rounded-2xl hover:bg-white/5 transition-colors group cursor-pointer"
                                        onClick={() => {
                                            if (viewer.userId) {
                                                setIsViewsOpen(false);
                                                if (onViewProfile) {
                                                    onViewProfile(viewer.userId, viewer.name, viewerBlurred ? '/avatar-fallback.svg' : viewer.photoUrl);
                                                } else {
                                                    onClose();
                                                    router.push(`/profile/${viewer.userId}`);
                                                }
                                            }
                                        }}
                                    >
                                        {/* Avatar with Liked/Reaction badge */}
                                        <div className="relative flex-shrink-0">
                                            <img
                                                src={viewerBlurred ? '/avatar-fallback.svg' : (viewer.photoUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(viewer.name || 'User')}`)}
                                                alt={viewer.name}
                                                className={`w-12 h-12 rounded-full object-cover border-2 border-white/20 bg-gray-800 ${viewerBlurred ? 'blur-md' : ''}`}
                                                onError={(e) => { const t = e.target as HTMLImageElement; t.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(viewer.name || 'U')}`; }}
                                            />
                                            {(viewer.hasLiked || viewer.reactionEmoji) && (
                                                <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-black border border-white/30 flex items-center justify-center text-xs shadow-md">
                                                    {viewer.reactionEmoji || '❤️'}
                                                </span>
                                            )}
                                            {Boolean((viewer as any)?.isOnline || (Array.isArray(onlineUsers) && ((viewer.userId && onlineUsers.includes(viewer.userId)) || (viewer.id && onlineUsers.includes(viewer.id))))) && !(viewer.hasLiked || viewer.reactionEmoji) && (
                                                <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 rounded-full border-2 border-black animate-pulse" title="Online"></div>
                                            )}
                                        </div>

                                        {/* Info */}
                                        <div className="flex-1 min-w-0">
                                            <div className="font-bold text-white text-sm truncate flex items-center gap-1.5">
                                                <span className="truncate">{viewer.name}</span>
                                                {viewer.hasLiked && <span className="text-[10px] text-rose-400 font-bold">Liked</span>}
                                            </div>
                                            <div className="flex items-center gap-1.5 mt-0.5">
                                                <span className="text-white/60 text-xs font-medium">{relTime}</span>
                                                {exactTime && <span className="text-white/30 text-xs">·</span>}
                                                {exactTime && <span className="text-white/40 text-xs">{exactTime}</span>}
                                            </div>
                                        </div>

                                        {/* View Profile Button */}
                                        {viewer.userId && (
                                            <span className="flex-shrink-0 text-xs font-bold text-indigo-400 hover:text-indigo-300 bg-indigo-500/20 hover:bg-indigo-500/30 px-3 py-1.5 rounded-full transition-all border border-indigo-500/30">
                                                View
                                            </span>
                                        )}
                                    </div>
                                );
                            });
                        })()}
                    </div>
                </div>
            )}

            {/* Question Sticker Reply Overlay */}
            {activeQuestionSticker && (
                <div
                    className="absolute inset-0 bg-black/80 backdrop-blur-md z-[1300] flex items-center justify-center p-6 animate-in fade-in duration-150"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setActiveQuestionSticker(null)}
                >
                    <div
                        className="bg-slate-900 border border-white/20 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">💬 Ask / Answer</span>
                            <button type="button" onClick={() => setActiveQuestionSticker(null)} className="text-white/60 hover:text-white cursor-pointer">
                                <X size={18} />
                            </button>
                        </div>
                        <p className="text-sm font-bold text-white">{activeQuestionSticker.content}</p>
                        <textarea
                            autoFocus
                            rows={3}
                            maxLength={180}
                            value={questionAnswer}
                            onChange={(e) => setQuestionAnswer(e.target.value)}
                            placeholder="Write your reply..."
                            className="w-full rounded-2xl bg-slate-800 border border-white/15 p-3 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-amber-400 resize-none"
                        />
                        <button
                            type="button"
                            disabled={!questionAnswer.trim() || submittingSticker}
                            onClick={async () => {
                                if (!story?.id || !activeUser?.id || !questionAnswer.trim()) return;
                                setSubmittingSticker(true);
                                try {
                                    const sk = String(activeQuestionSticker.id || 'question');
                                    await api.profile.respondToStorySticker(activeUser.id, story.id, {
                                        stickerId: sk,
                                        stickerType: 'question',
                                        value: questionAnswer.trim()
                                    });
                                    setAnsweredStickerIds(prev => ({ ...prev, [sk]: true }));
                                    toast.success('Response sent!');
                                    setActiveQuestionSticker(null);
                                } catch (e: any) {
                                    toast.error(e?.message || 'Failed to send response');
                                } finally {
                                    setSubmittingSticker(false);
                                }
                            }}
                            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 font-black text-xs disabled:opacity-50 cursor-pointer"
                        >
                            {submittingSticker ? 'Sending...' : 'Send Response'}
                        </button>
                    </div>
                </div>
            )}

            {/* Name Highlight Modal (Instagram-style highlight naming) */}
            {showHighlightPrompt && (
                <div
                    className="absolute inset-0 bg-black/80 backdrop-blur-md z-[1300] flex items-center justify-center p-6 animate-in fade-in duration-150"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setShowHighlightPrompt(false)}
                >
                    <div
                        className="bg-slate-900 border border-white/20 rounded-3xl max-w-xs w-full p-5 space-y-4 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                                <Star size={14} fill="currentColor" /> Add to Highlights
                            </span>
                            <button type="button" onClick={() => setShowHighlightPrompt(false)} className="text-white/60 hover:text-white cursor-pointer">
                                <X size={18} />
                            </button>
                        </div>
                        <input
                            type="text"
                            autoFocus
                            maxLength={28}
                            value={highlightTitleInput}
                            onChange={(e) => setHighlightTitleInput(e.target.value)}
                            placeholder="Highlight name (e.g. Travel, Vibes)..."
                            className="w-full rounded-xl bg-slate-800 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
                        />
                        <div className="flex flex-wrap gap-1.5">
                            {['Moments', 'Travel', 'Family', 'Favorites'].map(preset => (
                                <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setHighlightTitleInput(preset)}
                                    className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white/85 cursor-pointer"
                                >
                                    {preset}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={async () => {
                                if (!story?.id) return;
                                const cleanTitle = highlightTitleInput.trim() || undefined;
                                try {
                                    const res = await api.profile.toggleStoryHighlight(story.id, cleanTitle);
                                    if (res?.success) {
                                        setIsHighlighted(res.isHighlight);
                                        story.isHighlight = res.isHighlight;
                                        if (res.highlightTitle) story.highlightTitle = res.highlightTitle;
                                        onHighlightToggle?.(story.id, res.isHighlight, res.highlightTitle);
                                        toast.success(`Pinned${res.highlightTitle ? ` "${res.highlightTitle}"` : ''} to Profile Highlights ⭐`);
                                    }
                                    setShowHighlightPrompt(false);
                                } catch (err: any) {
                                    toast.error(err?.message || 'Failed to save highlight');
                                }
                            }}
                            className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs cursor-pointer flex items-center justify-center gap-1.5"
                        >
                            <Check size={14} /> Pin Highlight
                        </button>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {isConfirmingDelete && (
                <div 
                    className="absolute inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6 animate-in fade-in duration-200"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="bg-[#1e1e24] border border-white/20 p-6 rounded-3xl max-w-xs w-full text-center space-y-4 shadow-2xl">
                        <div className="w-14 h-14 bg-red-500/20 text-red-400 rounded-full flex items-center justify-center mx-auto border border-red-500/30">
                            <Trash2 size={28} />
                        </div>
                        <div>
                            <h3 className="text-white font-extrabold text-lg">Delete Story?</h3>
                            <p className="text-white/60 text-xs mt-1">This story will be permanently removed from your profile and feed.</p>
                        </div>
                        <div className="flex gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setIsConfirmingDelete(false)}
                                className="flex-1 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    setIsConfirmingDelete(false);
                                    if (story?.id) {
                                        try {
                                            if (onDelete) {
                                                await onDelete(story.id);
                                            } else {
                                                await api.profile.deleteStory(story.id);
                                            }
                                            toast.success('Story deleted! 🗑️');
                                            
                                            const remaining = storiesList.filter(s => String(s.id) !== String(story.id));
                                            if (hasUserQueue) {
                                                setQueueOverrides(prev => ({ ...prev, [activeUserId]: remaining }));
                                            }
                                            if (remaining.length > 0) {
                                                setStoriesList(remaining);
                                                setCurrentIndex(prev => Math.min(prev, remaining.length - 1));
                                            } else if (hasUserQueue && queueIndex < userQueue!.length - 1) {
                                                goToQueueUser(queueIndex + 1, 0);
                                            } else {
                                                onClose();
                                            }
                                        } catch (err: any) {
                                            toast.error(err.message || 'Failed to delete story');
                                        }
                                    }
                                }}
                                className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-bold transition-all shadow-lg shadow-red-500/30 cursor-pointer"
                            >
                                Delete
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Hidden helper functions */}
            {null}
        </div>
    );

    async function handleSendReply() {
        if (!replyText.trim() || isSending || !activeUser?.id) return;

        setIsSending(true);
        try {
            const textsVal = story.texts && story.texts.length > 0 ? encodeURIComponent(JSON.stringify(story.texts)) : '';
            const cId = activeUser.id;
            const cName = encodeURIComponent(activeUser.name || activeUser.full_name || 'User');
            const cPhoto = encodeURIComponent(activeUser.photoUrl || activeUser.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(activeUser.name || 'User')}`);
            const storyUrlEncoded = encodeURIComponent(story.url);
            const storyContext = `[STORY_REPLY:${storyUrlEncoded}:${story.type}:${textsVal}:${cId}:${cName}:${cPhoto}]${replyText}`;
            
            await api.interactions.sendDirectMessage(activeUser.id, storyContext);

            setReplyText('');
            toast.success('Reply sent! 🚀');
            setTimeout(() => setIsSending(false), 500);
        } catch (error: any) {
            console.error('Failed to send reply:', error);
            setIsSending(false);
            if (!notifyIfPhotoRequired(error, toast, () => { onClose(); router.push('/dashboard?tab=profile'); })) {
                toast.error(error.message || 'Failed to send reply. Please try again.');
            }
        }
    }

    async function handleLikeStory(forceTrue = false) {
        if (!story?.id || !activeUser?.id) return;
        const newLiked = forceTrue ? true : !isLiked;
        if (forceTrue && isLiked) return;

        setIsLiked(newLiked);
        setLocalLikes(prev => newLiked ? prev + 1 : Math.max(0, prev - 1));
        if (currentUserId) {
            if (newLiked) {
                setLikesList(prev => prev.some((l: any) => String(l.userId) === String(currentUserId))
                    ? prev
                    : [...prev, { userId: currentUserId, name: currentUser?.full_name || currentUser?.name || 'You', likedAt: new Date().toISOString() }]);
            } else {
                setLikesList(prev => prev.filter((l: any) => String(l.userId) !== String(currentUserId)));
            }
        }

        try {
            await api.profile.likeStory(activeUser.id, story.id, newLiked);
        } catch (e) {
            setIsLiked(!newLiked);
            setLocalLikes(prev => newLiked ? Math.max(0, prev - 1) : prev + 1);
        }
    }

    if (mounted && typeof document !== 'undefined') {
        return createPortal(modalMarkup, document.body);
    }

    return modalMarkup;
};

export default StoryModal;

