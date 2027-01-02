import { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, MapPin, MessageSquareText, Hourglass, Camera, AtSign, Hash, Clock, Eye, EyeOff, Pencil, Undo2, Globe, Users, Palette } from 'lucide-react';
import Cropper from 'react-easy-crop';
import Draggable, { DraggableData, DraggableEvent } from 'react-draggable';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';
import StoryMusicStudio, { StoryMusicData } from './StoryMusicStudio';
import StoryMusicSticker from './StoryMusicSticker';
import StoryStickerPicker, { StickerItem } from './StoryStickerPicker';
import { useVisualViewport } from '@/lib/useVisualViewport';

const GRADIENT_BACKGROUNDS = [
    { id: 'sunset', name: 'Sunset', css: 'linear-gradient(135deg, #f97316 0%, #ec4899 50%, #7c3aed 100%)', stops: ['#f97316', '#ec4899', '#7c3aed'] },
    { id: 'midnight', name: 'Midnight', css: 'linear-gradient(135deg, #0f172a 0%, #312e81 55%, #6d28d9 100%)', stops: ['#0f172a', '#312e81', '#6d28d9'] },
    { id: 'rosegold', name: 'Rose', css: 'linear-gradient(135deg, #fb7185 0%, #f43f5e 45%, #fbbf24 100%)', stops: ['#fb7185', '#f43f5e', '#fbbf24'] },
    { id: 'aurora', name: 'Aurora', css: 'linear-gradient(135deg, #059669 0%, #0d9488 50%, #2563eb 100%)', stops: ['#059669', '#0d9488', '#2563eb'] },
    { id: 'lavender', name: 'Dream', css: 'linear-gradient(135deg, #a855f7 0%, #ec4899 50%, #3b82f6 100%)', stops: ['#a855f7', '#ec4899', '#3b82f6'] },
    { id: 'obsidian', name: 'Classic', css: 'linear-gradient(135deg, #18181b 0%, #27272a 50%, #3f3f46 100%)', stops: ['#18181b', '#27272a', '#3f3f46'] },
];

const FONT_OPTIONS = [
    { label: 'Classic', value: 'sans-serif' },
    { label: 'Serif', value: 'serif' },
    { label: 'Typewriter', value: 'monospace' },
    { label: 'Playful', value: "'Comic Sans MS', cursive, sans-serif" },
    { label: 'Bold', value: "'Impact', sans-serif" },
    { label: 'Elegant', value: "'Brush Script MT', cursive, serif" },
];

const INTERACTIVE_STICKER_TYPES = new Set([
    'question', 'slider', 'countdown', 'addyours', 'mention', 'hashtag', 'location', 'giphy'
]);

interface StoryCreatorProps {
    storyFiles: File[];
    storyPreviewUrls: string[];
    initialTextMode?: boolean;
    onClose: () => void;
    onSuccess: () => void;
}

const STORY_FILTERS = [
    { name: 'Normal', filter: 'none' },
    { name: 'Warm Sunset 🌅', filter: 'sepia(0.15) saturate(1.25) contrast(1.1) brightness(1.02)' },
    { name: 'Soft Glam 🌸', filter: 'brightness(1.12) contrast(0.92) saturate(1.05) sepia(0.05)' },
    { name: 'Classic Film 🎬', filter: 'contrast(1.15) saturate(1.1) brightness(0.98) sepia(0.08)' },
    { name: 'Bright & Airy ☀️', filter: 'brightness(1.15) contrast(1.05) saturate(1.12)' },
    { name: 'Moody Matte 🖤', filter: 'contrast(1.15) saturate(0.85) brightness(0.96) sepia(0.05)' },
    { name: 'Golden Hour 🌇', filter: 'sepia(0.25) saturate(1.3) contrast(1.05) brightness(1.03)' },
    { name: 'Monochrome 📸', filter: 'grayscale(1) contrast(1.25) brightness(0.98)' },
    { name: 'Lofi Portrait 🎞️', filter: 'contrast(1.18) saturate(1.15) brightness(0.97) sepia(0.05)' },
    { name: 'Cool Light ❄️', filter: 'contrast(1.08) saturate(1.1) brightness(1.04) hue-rotate(-3deg)' },
    { name: 'Warm Bronze 🤎', filter: 'sepia(0.2) saturate(1.2) contrast(1.12) brightness(0.95)' },
    { name: 'Natural Glow ✨', filter: 'saturate(1.2) contrast(1.06) brightness(1.02)' }
];

const MUSIC_TRACKS = [
    { id: 'none', name: 'No Music', url: '' },
    { id: 'lofi', name: 'Chill Lo-Fi ☕', url: 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3' },
    { id: 'romantic', name: 'Romantic Piano 💖', url: 'https://cdn.pixabay.com/download/audio/2022/03/10/audio_c8c8a73467.mp3' },
    { id: 'upbeat', name: 'Upbeat Pop 🕺', url: 'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3' },
    { id: 'cinematic', name: 'Epic Vibe 🎬', url: 'https://cdn.pixabay.com/download/audio/2022/01/18/audio_d0a13f69d2.mp3' },
    { id: 'acoustic', name: 'Acoustic Guitar 🎸', url: 'https://cdn.pixabay.com/download/audio/2022/02/10/audio_fc48af67b2.mp3' },
    { id: 'electronic', name: 'Electronic 🎧', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3' },
    { id: 'bollywood', name: 'Desi Beats 🥁', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-8.mp3' },
    { id: 'devotional', name: 'Devotional Flute 🕉️', url: 'https://cdn.pixabay.com/download/audio/2022/01/26/audio_9bc6b3a0cc.mp3' },
    { id: 'pop', name: 'Summer Pop ☀️', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3' },
    { id: 'jazz', name: 'Midnight Jazz 🎷', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3' },
    { id: 'retro', name: 'Synthwave Retro ⚡', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3' },
    { id: 'classical', name: 'Symphony Classic 🎻', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3' },
    { id: 'rock', name: 'Energetic Rock 🎸', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-7.mp3' },
    { id: 'chillout', name: 'Ambient Chillout 🌊', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-10.mp3' },
    { id: 'party', name: 'Club Party Beat 🔥', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-12.mp3' }
];

function rotateSize(width: number, height: number, rotation: number) {
    const rotRad = (rotation * Math.PI) / 180;
    return {
        width: Math.abs(Math.cos(rotRad) * width) + Math.abs(Math.sin(rotRad) * height),
        height: Math.abs(Math.sin(rotRad) * width) + Math.abs(Math.cos(rotRad) * height),
    };
}

async function getCroppedImg(
    imageSrc: string,
    pixelCrop: { x: number; y: number; width: number; height: number },
    rotation = 0,
    filter = 'none'
): Promise<string> {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = imageSrc;
    await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2d context');

    const rotRad = (rotation * Math.PI) / 180;
    const { width: bWidth, height: bHeight } = rotateSize(image.width, image.height, rotation);

    canvas.width = bWidth;
    canvas.height = bHeight;

    ctx.translate(bWidth / 2, bHeight / 2);
    ctx.rotate(rotRad);
    ctx.translate(-image.width / 2, -image.height / 2);
    ctx.drawImage(image, 0, 0);

    const croppedCanvas = document.createElement('canvas');
    const croppedCtx = croppedCanvas.getContext('2d');
    if (!croppedCtx) throw new Error('No cropped context');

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

    return croppedCanvas.toDataURL('image/jpeg', 0.85);
}

export default function StoryCreator({ storyFiles, storyPreviewUrls, initialTextMode = false, onClose, onSuccess }: StoryCreatorProps) {
    const toast = useToast();
    const { isMobile: isViewportMobile, isKeyboardOpen, viewportHeight, viewportTop } = useVisualViewport();
    const [activeFilter, setActiveFilter] = useState<string>('none');
    const [isUploadingStory, setIsUploadingStory] = useState(false);
    const isUploadingRef = useRef(false);
    const hasUploadedRef = useRef(false);
    const clientUploadIdRef = useRef<string>(
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `story_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
    );
    const [audience, setAudience] = useState<'all' | 'connections'>('all');
    const [gradientIndex, setGradientIndex] = useState(0);
    const [isDrawingMode, setIsDrawingMode] = useState(false);
    const [brushColor, setBrushColor] = useState('#ffffff');
    const [brushSize, setBrushSize] = useState(6);
    const [strokes, setStrokes] = useState<Array<{ points: Array<{ nx: number; ny: number }>; color: string; size: number }>>([]);
    const activeStrokeRef = useRef<Array<{ nx: number; ny: number }>>([]);
    const [isDrawingStroke, setIsDrawingStroke] = useState(false);
    const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const isSlideshow = storyFiles.length > 1;
    const isTextOnly = Boolean(initialTextMode || storyFiles.length === 0);
    const isVideoStory = storyFiles.length > 0 && Boolean(storyFiles[0]?.type?.startsWith('video'));
    const [currentSlideIndex, setCurrentSlideIndex] = useState(0);

    useEffect(() => {
        if (!isSlideshow || storyPreviewUrls.length <= 1) return;
        const interval = setInterval(() => {
            setCurrentSlideIndex(prev => (prev + 1) % storyPreviewUrls.length);
        }, 3000);
        return () => clearInterval(interval);
    }, [isSlideshow, storyPreviewUrls.length]);
    
    // Video Trimming State
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [videoDuration, setVideoDuration] = useState<number>(0);
    const [startTime, setStartTime] = useState<number>(0);
    const [endTime, setEndTime] = useState<number>(60);
    const [isPlaying, setIsPlaying] = useState<boolean>(true);
    
    // Text Overlay State
    interface TextOverlay {
        id: string;
        text: string;
        color: string;
        x: number;
        y: number;
        nx?: number;
        ny?: number;
        fontFamily: string;
        bgStyle: 'plain' | 'highlight' | 'neon';
        scale: number;
    }
    const [texts, setTexts] = useState<TextOverlay[]>([]);
    const [isAddingText, setIsAddingText] = useState(false);
    const [currentText, setCurrentText] = useState('');
    const [currentColor, setCurrentColor] = useState('white');
    const [currentFont, setCurrentFont] = useState('sans-serif');
    const [currentBgStyle, setCurrentBgStyle] = useState<'plain' | 'highlight' | 'neon'>('plain');
    const [currentScale, setCurrentScale] = useState(1);
    
    // Sticker Overlay State
    interface StickerOverlay {
        id: string;
        type: 'giphy' | 'aesthetic_text' | 'doodle' | 'image' | 'emoji' | 'location' | 'question' | 'slider' | 'countdown' | 'addyours' | 'mention' | 'hashtag' | 'time' | 'badge';
        content: string;
        subtext?: string;
        bgColor?: string;
        textColor?: string;
        extraData?: any;
        imageUrl?: string;
        x: number;
        y: number;
        nx?: number;
        ny?: number;
        scale: number;
    }
    const [stickers, setStickers] = useState<StickerOverlay[]>([]);
    const [activeStickerId, setActiveStickerId] = useState<string | null>(null);
    const [isSelectingSticker, setIsSelectingSticker] = useState(false);
    const [isDraggingSticker, setIsDraggingSticker] = useState(false);
    const [showMusicSticker, setShowMusicSticker] = useState(true);
    
    // Drag State for Trash Zone
    const [isDraggingText, setIsDraggingText] = useState(false);
    
    // Crop State
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
    const onCropComplete = useCallback((croppedArea: any, croppedAreaPixels: any) => {
        setCroppedAreaPixels(croppedAreaPixels);
    }, []);
    const previewContainerRef = useRef<HTMLDivElement>(null);

    const [isSelectingMusic, setIsSelectingMusic] = useState(false);
    const [selectedMusic, setSelectedMusic] = useState<string>('none');
    const [customMusicData, setCustomMusicData] = useState<StoryMusicData | null>(null);
    const [audioCurrentTime, setAudioCurrentTime] = useState(0);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    const activeMusic = customMusicData || (selectedMusic !== 'none' ? {
        id: selectedMusic,
        title: MUSIC_TRACKS.find(m => m.id === selectedMusic)?.name || selectedMusic,
        artist: 'Story Music',
        audioUrl: MUSIC_TRACKS.find(m => m.id === selectedMusic)?.url || '',
        startOffset: 0,
        hideSticker: !showMusicSticker
    } : null);

    // Play selected music in Story Creator preview
    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
        }

        if (activeMusic && activeMusic.audioUrl) {
            const audio = new Audio(activeMusic.audioUrl);
            audio.volume = 0.8;
            audio.loop = true;
            audioRef.current = audio;

            if (activeMusic.startOffset > 0) {
                try { audio.currentTime = activeMusic.startOffset; } catch (e) {}
            }

            audio.ontimeupdate = () => {
                setAudioCurrentTime(audio.currentTime);
            };

            audio.play().catch(e => console.log("StoryCreator audio play error:", e));

            return () => {
                audio.pause();
                audioRef.current = null;
            };
        }
    }, [activeMusic?.id, activeMusic?.audioUrl, activeMusic?.startOffset]);

    const redrawCanvas = useCallback((strokeList = strokes, liveStroke?: Array<{ nx: number; ny: number }>) => {
        const canvas = drawCanvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        if (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height)) {
            canvas.width = Math.round(rect.width);
            canvas.height = Math.round(rect.height);
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const all = liveStroke && liveStroke.length > 0
            ? [...strokeList, { points: liveStroke, color: brushColor, size: brushSize }]
            : strokeList;

        all.forEach((stroke) => {
            if (!stroke.points || stroke.points.length === 0) return;
            ctx.beginPath();
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth = stroke.size;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const first = stroke.points[0];
            ctx.moveTo(first.nx * canvas.width, first.ny * canvas.height);
            for (let idx = 1; idx < stroke.points.length; idx++) {
                const pt = stroke.points[idx];
                ctx.lineTo(pt.nx * canvas.width, pt.ny * canvas.height);
            }
            if (stroke.points.length === 1) {
                ctx.lineTo(first.nx * canvas.width + 0.01, first.ny * canvas.height + 0.01);
            }
            ctx.stroke();
        });
    }, [strokes, brushColor, brushSize]);

    useEffect(() => {
        redrawCanvas(strokes);
    }, [strokes, viewportHeight, redrawCanvas]);

    useEffect(() => {
        if (initialTextMode && texts.length === 0) {
            setIsAddingText(true);
        }
    }, [initialTextMode]);

    const applyFilterAndUpload = async () => {
        if (isUploadingRef.current || hasUploadedRef.current) return;
        if (!isTextOnly && (!storyFiles || storyFiles.length === 0)) return;
        if (isTextOnly && texts.length === 0 && stickers.length === 0 && strokes.length === 0) {
            toast.info('Write a quote, add a sticker, or draw something first!');
            setIsAddingText(true);
            return;
        }
        isUploadingRef.current = true;
        setIsUploadingStory(true);

        const musicPayload = activeMusic
            ? JSON.stringify({ ...activeMusic, hideSticker: !showMusicSticker })
            : '';

        try {
            let finalData: FormData | string;

            if (isSlideshow) {
                // For Slideshows, we send all files to the backend
                const formData = new FormData();
                storyFiles.forEach(file => {
                    formData.append('media', file);
                });
                if (musicPayload) formData.append('music', musicPayload);
                formData.append('audience', audience);
                if (texts.length > 0) formData.append('texts', JSON.stringify(texts));
                if (stickers.length > 0) formData.append('stickers', JSON.stringify(stickers));
                finalData = formData;
            } else if (isVideoStory) {
                const formData = new FormData();
                formData.append('media', storyFiles[0]);
                if (musicPayload) formData.append('music', musicPayload);
                formData.append('audience', audience);
                
                if (videoDuration > 0) {
                    formData.append('startTime', startTime.toString());
                    formData.append('endTime', endTime.toString());
                }
                
                if (texts.length > 0) formData.append('texts', JSON.stringify(texts));
                if (stickers.length > 0) formData.append('stickers', JSON.stringify(stickers));
                
                finalData = formData;
            } else {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error("Canvas not supported");

                if (isTextOnly) {
                    canvas.width = 1080;
                    canvas.height = 1920;
                    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
                    const stops = GRADIENT_BACKGROUNDS[gradientIndex].stops;
                    grad.addColorStop(0, stops[0]);
                    if (stops[1]) grad.addColorStop(0.5, stops[1]);
                    if (stops[2]) grad.addColorStop(1, stops[2]);
                    ctx.fillStyle = grad;
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                } else {
                    // Apply Crop, Filter & Text (Single Image)
                    let imageSrc = storyPreviewUrls[0];
                    if (croppedAreaPixels) {
                        try {
                            imageSrc = await getCroppedImg(
                                storyPreviewUrls[0],
                                croppedAreaPixels,
                                rotation,
                                activeFilter
                            );
                        } catch (cropErr) {
                            console.error("Failed to crop image:", cropErr);
                        }
                    }

                    const img = new Image();
                    img.crossOrigin = "anonymous";
                    await new Promise((resolve, reject) => {
                        img.onload = resolve;
                        img.onerror = reject;
                        img.src = imageSrc;
                    });

                    canvas.width = img.width;
                    canvas.height = img.height;

                    if (!croppedAreaPixels && activeFilter !== 'none') {
                        ctx.filter = activeFilter;
                    }
                    ctx.drawImage(img, 0, 0);
                    ctx.filter = 'none';
                }

                // Helper stage dimensions matching 9:16 canvas coordinates
                let stageRectWidth = 390;
                let stageRectHeight = 693;
                let viewWidth = 390;
                let viewHeight = 693;
                if (previewContainerRef.current) {
                    const containerRect = previewContainerRef.current.getBoundingClientRect();
                    stageRectWidth = containerRect.width;
                    stageRectHeight = containerRect.height;
                    viewWidth = containerRect.width;
                    viewHeight = containerRect.height;
                    if (viewWidth / viewHeight > 9 / 16) {
                        viewWidth = viewHeight * (9 / 16);
                    } else {
                        viewHeight = viewWidth / (9 / 16);
                    }
                }
                const scaleX = canvas.width / viewWidth;
                const scaleY = canvas.height / viewHeight;

                // Burn Freehand Brush Strokes
                if (strokes.length > 0) {
                    strokes.forEach((stroke) => {
                        if (!stroke.points || stroke.points.length === 0) return;
                        ctx.save();
                        ctx.beginPath();
                        ctx.strokeStyle = stroke.color;
                        ctx.lineWidth = stroke.size * scaleX;
                        ctx.lineCap = 'round';
                        ctx.lineJoin = 'round';
                        const toCanvasCoord = (pt: { nx: number; ny: number }) => {
                            const dx = pt.nx * stageRectWidth - stageRectWidth / 2;
                            const dy = pt.ny * stageRectHeight - stageRectHeight / 2;
                            return {
                                x: canvas.width / 2 + dx * scaleX,
                                y: canvas.height / 2 + dy * scaleY
                            };
                        };
                        const p0 = toCanvasCoord(stroke.points[0]);
                        ctx.moveTo(p0.x, p0.y);
                        for (let idx = 1; idx < stroke.points.length; idx++) {
                            const p = toCanvasCoord(stroke.points[idx]);
                            ctx.lineTo(p.x, p.y);
                        }
                        if (stroke.points.length === 1) {
                            ctx.lineTo(p0.x + 0.5, p0.y + 0.5);
                        }
                        ctx.stroke();
                        ctx.restore();
                    });
                }

                // Draw Text Overlays
                if (texts.length > 0 && previewContainerRef.current) {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';

                    texts.forEach(t => {
                        const canvasX = (canvas.width / 2) + (t.x * scaleX);
                        const canvasY = (canvas.height / 2) + (t.y * scaleY);
                        
                        const lines = t.text.split('\n');
                        const baseFontSize = Math.floor(canvas.width * 0.08); // Base font size
                        const fontSize = baseFontSize * t.scale;
                        ctx.font = `bold ${fontSize}px ${t.fontFamily}`;
                        const lineHeight = fontSize * 1.2;
                        const startY = canvasY - ((lines.length - 1) * lineHeight) / 2;

                        if (t.bgStyle === 'neon') {
                            ctx.fillStyle = t.color;
                            ctx.shadowColor = t.color;
                            ctx.shadowBlur = 20;
                            ctx.shadowOffsetX = 0;
                            ctx.shadowOffsetY = 0;
                            
                            // Draw multiple times to intensify neon glow
                            lines.forEach((line, index) => {
                                ctx.fillText(line, canvasX, startY + (index * lineHeight));
                                ctx.fillText(line, canvasX, startY + (index * lineHeight));
                            });
                        } else if (t.bgStyle === 'highlight') {
                            ctx.shadowColor = 'transparent';
                            ctx.shadowBlur = 0;
                            
                            // Draw background rectangles
                            ctx.fillStyle = t.color;
                            lines.forEach((line, index) => {
                                const metrics = ctx.measureText(line);
                                const paddingX = fontSize * 0.5;
                                const paddingY = fontSize * 0.2;
                                ctx.fillRect(
                                    canvasX - (metrics.width / 2) - paddingX,
                                    startY + (index * lineHeight) - (fontSize / 2) - paddingY,
                                    metrics.width + (paddingX * 2),
                                    fontSize + (paddingY * 2)
                                );
                            });

                            // Draw text on top
                            ctx.fillStyle = t.color === 'white' ? 'black' : 'white';
                            lines.forEach((line, index) => {
                                ctx.fillText(line, canvasX, startY + (index * lineHeight));
                            });
                        } else {
                            ctx.fillStyle = t.color;
                            ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
                            ctx.shadowBlur = 15;
                            ctx.shadowOffsetX = 2;
                            ctx.shadowOffsetY = 2;
                            lines.forEach((line, index) => {
                                ctx.fillText(line, canvasX, startY + (index * lineHeight));
                            });
                        }
                    });
                }

                // Split stickers: burn static visual stickers onto JPEG, send interactive/animated ones in FormData
                const burnStickers = stickers.filter(s => !INTERACTIVE_STICKER_TYPES.has(s.type));
                const overlayStickers = stickers.filter(s => INTERACTIVE_STICKER_TYPES.has(s.type));

                if (burnStickers.length > 0 && previewContainerRef.current) {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';

                    for (const s of burnStickers) {
                        const canvasX = (canvas.width / 2) + (s.x * scaleX);
                        const canvasY = (canvas.height / 2) + (s.y * scaleY);
                        
                        if (s.type === 'image') {
                            if (s.imageUrl) {
                                try {
                                    const img = new Image();
                                    img.crossOrigin = 'anonymous';
                                    img.src = s.imageUrl;
                                    await new Promise((res) => { img.onload = res; img.onerror = res; });
                                    const imgWidth = Math.floor(canvas.width * 0.3 * (s.scale || 1));
                                    const imgHeight = (img.height / img.width) * imgWidth || imgWidth;
                                    ctx.drawImage(img, canvasX - imgWidth / 2, canvasY - imgHeight / 2, imgWidth, imgHeight);
                                } catch (e) {}
                            }
                        } else if (s.type === 'aesthetic_text') {
                            const baseFontSize = Math.floor(canvas.width * 0.07);
                            const fontSize = baseFontSize * (s.scale || 1);
                            ctx.font = `italic bold ${fontSize}px Georgia, serif`;
                            ctx.shadowColor = 'rgba(0,0,0,0.8)';
                            ctx.shadowBlur = 12;
                            ctx.fillStyle = s.textColor?.includes('pink') ? '#f472b6' : (s.textColor?.includes('amber') || s.textColor?.includes('gold') ? '#fcd34d' : '#ffffff');
                            ctx.fillText(s.content, canvasX, canvasY);
                        } else if (s.type === 'emoji') {
                            const baseFontSize = Math.floor(canvas.width * 0.12);
                            const fontSize = baseFontSize * (s.scale || 1);
                            ctx.font = `${fontSize}px sans-serif`;
                            ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
                            ctx.shadowBlur = 10;
                            ctx.shadowOffsetX = 0;
                            ctx.shadowOffsetY = 4;
                            ctx.fillText(s.content, canvasX, canvasY);
                        } else {
                            const baseFontSize = Math.floor(canvas.width * 0.045);
                            const fontSize = baseFontSize * (s.scale || 1);
                            ctx.font = `bold ${fontSize}px sans-serif`;
                            const metrics = ctx.measureText(s.content);
                            const paddingX = fontSize * 0.8;
                            const paddingY = fontSize * 0.4;
                            
                            ctx.shadowColor = 'rgba(0,0,0,0.3)';
                            ctx.shadowBlur = 15;
                            ctx.fillStyle = s.bgColor?.includes('purple') ? '#9333ea' : 
                                            (s.bgColor?.includes('amber') || s.bgColor?.includes('yellow') ? '#f59e0b' : 
                                            (s.bgColor?.includes('blue') || s.bgColor?.includes('cyan') ? '#2563eb' : 
                                            (s.bgColor?.includes('emerald') || s.bgColor?.includes('teal') ? '#059669' : '#ec4899')));
                            
                            const rectWidth = metrics.width + (paddingX * 2);
                            const rectHeight = fontSize + (paddingY * 2);
                            const rectX = canvasX - (rectWidth / 2);
                            const rectY = canvasY - (rectHeight / 2);
                            const radius = rectHeight / 2;

                            const ctxAny = ctx as any;
                            ctxAny.beginPath();
                            if (typeof ctxAny.roundRect === 'function') {
                                ctxAny.roundRect(rectX, rectY, rectWidth, rectHeight, radius);
                            } else {
                                ctxAny.rect(rectX, rectY, rectWidth, rectHeight);
                            }
                            ctxAny.fill();

                            ctx.fillStyle = s.textColor?.includes('black') ? '#000000' : '#ffffff';
                            ctx.shadowColor = 'transparent';
                            ctx.fillText(s.content, canvasX, canvasY);
                        }
                    }
                }
                
                // Extract blob with optimized JPEG compression
                const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
                if (!blob) throw new Error("Failed to process image");

                const formData = new FormData();
                const originalBase = storyFiles[0]?.name ? storyFiles[0].name.replace(/\.[^/.]+$/, '') : 'story-moment';
                formData.append('media', blob, isTextOnly ? 'story-text.jpg' : `${originalBase}.jpg`);
                if (!isTextOnly && storyFiles[0] && typeof crypto !== 'undefined' && crypto.subtle) {
                    try {
                        const rawBytes = await storyFiles[0].arrayBuffer();
                        const digest = await crypto.subtle.digest('SHA-256', rawBytes);
                        const sourceHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
                        formData.append('sourceHash', sourceHash);
                    } catch (_) {}
                }
                if (musicPayload) formData.append('music', musicPayload);
                formData.append('audience', audience);
                if (overlayStickers.length > 0) formData.append('stickers', JSON.stringify(overlayStickers));
                finalData = formData;
            }

            if (finalData instanceof FormData) {
                finalData.append('clientUploadId', clientUploadIdRef.current);
            }

            // Cleanup audio
            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current = null;
            }

            const uploadRes = await api.profile.uploadStory(finalData as FormData, clientUploadIdRef.current);
            hasUploadedRef.current = true;
            toast.success(uploadRes?.duplicate ? "Story already uploaded!" : "Story uploaded successfully!");
            onSuccess();
        } catch (err: any) {
            console.error(err);
            isUploadingRef.current = false;
            setIsUploadingStory(false);
            toast.error(err.message || "Failed to upload story");
        } finally {
            if (!hasUploadedRef.current) {
                isUploadingRef.current = false;
                setIsUploadingStory(false);
            }
        }
    };

    const [mounted, setMounted] = useState(false);
    useEffect(() => { setMounted(true); }, []);

    const content = (
        <div
            style={isViewportMobile && isKeyboardOpen && viewportHeight > 0 ? { height: viewportHeight, top: viewportTop, bottom: 'auto' } : undefined}
            className="fixed inset-0 z-[99990] w-full h-[100dvh] flex flex-col justify-between bg-black overflow-hidden select-none"
        >
            <div className="bg-black w-full h-full flex-1 flex flex-col relative overflow-hidden">
                
                {/* Header Tools */}
                <div className="flex justify-between items-center px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top,0px))] absolute top-0 left-0 right-0 z-40 bg-gradient-to-b from-black/60 to-transparent">
                    <button 
                        onClick={() => {
                            if (audioRef.current) audioRef.current.pause();
                            onClose();
                        }}
                        className="text-white hover:bg-white/20 rounded-full p-2 transition-all"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                    
                    <div className="flex items-center gap-3">
                        {(customMusicData || selectedMusic !== 'none') && (
                            <button
                                onClick={() => setShowMusicSticker(prev => !prev)}
                                className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer backdrop-blur-md ${
                                    showMusicSticker ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/40 border border-indigo-400/30' : 'bg-black/60 text-white/70 border border-white/20'
                                }`}
                                title="Toggle Song Title Badge Visibility"
                            >
                                {showMusicSticker ? <Eye size={14} /> : <EyeOff size={14} />}
                                <span>{showMusicSticker ? 'Song Badge On' : 'Song Badge Off'}</span>
                            </button>
                        )}
                        <button 
                            onClick={() => setIsSelectingMusic(!isSelectingMusic)}
                            className={`text-white p-2 rounded-full transition-all ${selectedMusic !== 'none' || customMusicData || isSelectingMusic ? 'bg-indigo-500' : 'bg-black/40 hover:bg-white/20'}`}
                            title="Add Background Music"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>
                        </button>
                        {isTextOnly && (
                            <button
                                onClick={() => setGradientIndex((prev) => (prev + 1) % GRADIENT_BACKGROUNDS.length)}
                                className="text-white p-2 rounded-full transition-all w-10 h-10 flex items-center justify-center bg-black/40 hover:bg-white/20"
                                title="Change Background Theme"
                            >
                                <Palette size={20} />
                            </button>
                        )}
                        {!isSlideshow && !isVideoStory && (
                            <button
                                onClick={() => {
                                    setIsAddingText(false);
                                    setIsDrawingMode(prev => !prev);
                                }}
                                className={`text-white p-2 rounded-full transition-all w-10 h-10 flex items-center justify-center ${isDrawingMode || strokes.length > 0 ? 'bg-indigo-500' : 'bg-black/40 hover:bg-white/20'}`}
                                title="Draw / Brush"
                            >
                                <Pencil size={20} />
                            </button>
                        )}
                        {!isSlideshow && (
                            <>
                                <button 
                                    onClick={() => {
                                        setIsDrawingMode(false);
                                        setIsSelectingSticker(!isSelectingSticker);
                                    }}
                                    className={`text-white p-2 rounded-full transition-all text-xl w-10 h-10 flex items-center justify-center ${isSelectingSticker || stickers.length > 0 ? 'bg-indigo-500' : 'bg-black/40 hover:bg-white/20'}`}
                                    title="Add Emojis & Stickers"
                                >
                                    😊
                                </button>
                                <button 
                                    onClick={() => {
                                        setIsDrawingMode(false);
                                        setIsAddingText(!isAddingText);
                                    }}
                                    className={`text-white p-2 rounded-full transition-all font-serif font-bold text-xl leading-none w-10 h-10 flex items-center justify-center ${isAddingText || texts.length > 0 ? 'bg-indigo-500' : 'bg-black/40 hover:bg-white/20'}`}
                                    title="Add Text"
                                >
                                    Aa
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* Main Preview */}
                <div 
                    className="relative flex-1 flex items-center justify-center overflow-hidden w-full h-full bg-[#111]"
                    ref={previewContainerRef}
                >
                    {isSlideshow ? (
                        <div className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden">
                            {/* Ambient Blur Backdrop */}
                            {storyPreviewUrls[currentSlideIndex] && (
                                <div
                                    className="absolute inset-0 bg-cover bg-center blur-3xl opacity-40 scale-110 pointer-events-none transition-all duration-500"
                                    style={{ backgroundImage: `url(${storyPreviewUrls[currentSlideIndex]})` }}
                                />
                            )}
                            {/* Slideshow Preview Animation */}
                            <div className="relative w-full max-w-[500px] h-full flex items-center justify-center">
                                {storyPreviewUrls.map((url, index) => (
                                    <img
                                        key={index}
                                        src={url}
                                        className="absolute max-w-full max-h-full object-contain transition-opacity ease-in-out shadow-2xl"
                                        style={{ 
                                            opacity: currentSlideIndex === index ? 1 : 0,
                                            zIndex: currentSlideIndex === index ? 10 : 1,
                                            transitionDuration: '1500ms'
                                        }}
                                        alt={`Slide ${index}`}
                                    />
                                ))}
                            </div>
                            {/* Slideshow Indicator */}
                            <div className="absolute top-[max(6rem,calc(env(safe-area-inset-top,0px)+5rem))] left-0 right-0 flex justify-center gap-1.5 z-[100] px-4">
                                {storyPreviewUrls.map((_, i) => (
                                    <div 
                                        key={i} 
                                        className={`h-1.5 rounded-full transition-all duration-300 ${i === currentSlideIndex ? 'bg-white flex-1' : 'bg-white/30 w-3'}`} 
                                    />
                                ))}
                            </div>
                        </div>
                    ) : isVideoStory ? (
                        <div className="w-full h-full flex flex-col items-center justify-center relative bg-black overflow-hidden">
                            {/* Centered Video Container */}
                            <div className="relative w-full max-w-[500px] h-full flex items-center justify-center">
                                <video 
                                    ref={videoRef}
                                    src={storyPreviewUrls[0]} 
                                    autoPlay 
                                    playsInline
                                    className="max-w-full max-h-full object-contain shadow-2xl" 
                                    onLoadedMetadata={(e) => {
                                        const duration = e.currentTarget.duration;
                                        setVideoDuration(duration);
                                        setEndTime(Math.min(duration, 60));
                                        e.currentTarget.play().catch(() => setIsPlaying(false));
                                    }}
                                    onCanPlay={(e) => {
                                        if (videoDuration === 0) {
                                            const duration = e.currentTarget.duration;
                                            setVideoDuration(duration);
                                            setEndTime(Math.min(duration, 60));
                                        }
                                    }}
                                    onTimeUpdate={() => {
                                        if (videoRef.current && videoRef.current.currentTime >= endTime) {
                                            videoRef.current.currentTime = startTime;
                                            if (isPlaying) videoRef.current.play().catch(() => setIsPlaying(false));
                                        }
                                    }}
                                    onPlay={() => setIsPlaying(true)}
                                    onPause={() => setIsPlaying(false)}
                                />
                            </div>
                            
                            {/* Play/Pause Overlay Button */}
                            <button 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (videoRef.current) {
                                        if (isPlaying) {
                                            videoRef.current.pause();
                                        } else {
                                            videoRef.current.play().catch(() => setIsPlaying(false));
                                        }
                                    }
                                }}
                                className="absolute inset-0 flex items-center justify-center bg-black/10 hover:bg-black/20 transition-colors z-[5]"
                            >
                                {!isPlaying && (
                                    <div className="w-16 h-16 bg-black/50 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/20">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                                    </div>
                                )}
                            </button>
                            
                            {/* Trimming UI for Video */}
                            {!isAddingText && videoDuration > 0 && (
                                <div className="absolute bottom-24 left-4 right-4 bg-black/50 backdrop-blur-md p-4 rounded-2xl z-[100] border border-white/20 animate-in fade-in slide-in-from-bottom-4 shadow-xl">
                                    <div className="flex justify-between text-white text-xs mb-3 font-bold uppercase tracking-wider">
                                        <span className="bg-indigo-500/20 text-indigo-300 px-2 py-1 rounded-md">Start: {startTime.toFixed(1)}s</span>
                                        <span className="bg-pink-500/20 text-pink-300 px-2 py-1 rounded-md">End: {endTime.toFixed(1)}s (Max 60s)</span>
                                    </div>
                                    <div className="flex flex-col gap-4">
                                        <div className="relative">
                                            <input 
                                                type="range" 
                                                min="0" 
                                                max={videoDuration} 
                                                step="0.1" 
                                                value={startTime} 
                                                onChange={(e) => {
                                                    const newStart = parseFloat(e.target.value);
                                                    setStartTime(newStart);
                                                    if (endTime - newStart > 60) setEndTime(newStart + 60);
                                                    else if (newStart >= endTime) setEndTime(Math.min(newStart + 1, videoDuration));
                                                    if (videoRef.current) videoRef.current.currentTime = newStart;
                                                }} 
                                                className="w-full accent-indigo-500 bg-white/10 h-2 rounded-lg appearance-none cursor-pointer"
                                                style={{ WebkitAppearance: 'none' }}
                                            />
                                        </div>
                                        <div className="relative">
                                            <input 
                                                type="range" 
                                                min="0" 
                                                max={videoDuration} 
                                                step="0.1" 
                                                value={endTime} 
                                                onChange={(e) => {
                                                    const newEnd = parseFloat(e.target.value);
                                                    setEndTime(newEnd);
                                                    if (newEnd - startTime > 60) setStartTime(newEnd - 60);
                                                    else if (newEnd <= startTime) setStartTime(Math.max(newEnd - 1, 0));
                                                    if (videoRef.current) videoRef.current.currentTime = newEnd;
                                                }} 
                                                className="w-full accent-pink-500 bg-white/10 h-2 rounded-lg appearance-none cursor-pointer"
                                                style={{ WebkitAppearance: 'none' }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : isTextOnly ? (
                        <div
                            className="relative w-full h-full flex items-center justify-center transition-all duration-300"
                            style={{ background: GRADIENT_BACKGROUNDS[gradientIndex].css }}
                        >
                            <div className="relative w-full max-w-[500px] h-full border-x border-white/10 pointer-events-none" />
                        </div>
                    ) : (
                        <div className="relative w-full h-full">
                            
                            <div className="absolute inset-0">
                                {/* @ts-ignore */}
                                <Cropper
                                    image={storyPreviewUrls[0]}
                                    crop={crop}
                                    zoom={zoom}
                                    rotation={rotation}
                                    aspect={9 / 16}
                                    onCropChange={setCrop}
                                    onCropComplete={onCropComplete}
                                    onZoomChange={setZoom}
                                    onRotationChange={setRotation}
                                    showGrid={false}
                                    style={{
                                        containerStyle: { background: '#111' },
                                        mediaStyle: { filter: activeFilter !== 'none' ? activeFilter : 'none' }
                                    }}
                                />
                            </div>
                        </div>
                    )}
                    {/* Freehand Draw Canvas Layer */}
                    {!isSlideshow && !isVideoStory && (
                        <canvas
                            ref={drawCanvasRef}
                            className={`absolute inset-0 w-full h-full z-25 ${isDrawingMode ? 'pointer-events-auto cursor-crosshair touch-none' : 'pointer-events-none'}`}
                            onPointerDown={(e) => {
                                if (!isDrawingMode) return;
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width <= 0 || rect.height <= 0) return;
                                e.currentTarget.setPointerCapture?.(e.pointerId);
                                const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                                const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                                activeStrokeRef.current = [{ nx, ny }];
                                setIsDrawingStroke(true);
                                redrawCanvas(strokes, activeStrokeRef.current);
                            }}
                            onPointerMove={(e) => {
                                if (!isDrawingMode || !isDrawingStroke) return;
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width <= 0 || rect.height <= 0) return;
                                const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                                const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                                activeStrokeRef.current.push({ nx, ny });
                                redrawCanvas(strokes, activeStrokeRef.current);
                            }}
                            onPointerUp={(e) => {
                                if (!isDrawingMode || !isDrawingStroke) return;
                                try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch {}
                                const pts = activeStrokeRef.current;
                                activeStrokeRef.current = [];
                                setIsDrawingStroke(false);
                                if (pts.length > 0) {
                                    setStrokes(prev => [...prev, { points: pts, color: brushColor, size: brushSize }]);
                                }
                            }}
                            onPointerCancel={() => {
                                activeStrokeRef.current = [];
                                setIsDrawingStroke(false);
                                redrawCanvas(strokes);
                            }}
                        />
                    )}
                    {/* Music Badge Preview on Stage */}
                    {activeMusic && showMusicSticker && !isAddingText && (
                        <div className="absolute top-20 left-4 z-30 pointer-events-none">
                            <StoryMusicSticker music={activeMusic} isPlaying={true} />
                        </div>
                    )}

                    {/* Draggable Texts Layer */}
                            {!isAddingText && texts.map((t, i) => (
                                /* @ts-ignore */
                                <Draggable
                                    key={t.id}
                                    defaultPosition={{ x: t.x, y: t.y }}
                                    onStart={() => setIsDraggingText(true)}
                                    onStop={(_e: DraggableEvent, data: DraggableData) => {
                                        setIsDraggingText(false);
                                        // Update position in array
                                        const rect = previewContainerRef.current?.getBoundingClientRect();
                                        const nx = rect && rect.width > 0 ? Number(((data.x / rect.width) * 100).toFixed(2)) : undefined;
                                        const ny = rect && rect.height > 0 ? Number(((data.y / rect.height) * 100).toFixed(2)) : undefined;
                                        const newTexts = [...texts];
                                        newTexts[i] = { ...newTexts[i], x: data.x, y: data.y, nx, ny };
                                        
                                        // Delete logic: if dragged to bottom zone
                                        if (rect) {
                                            // Delete if in the bottom 20%
                                            if (data.y > (rect.height / 2) - (rect.height * 0.2)) {
                                                setTexts(texts.filter(text => text.id !== t.id));
                                                return;
                                            }
                                        }
                                        setTexts(newTexts);
                                    }}
                                >
                                    <div className="absolute top-1/2 left-1/2 cursor-move inline-block" style={{ zIndex: 20 }}>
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
                                            }}
                                        >
                                            {t.text}
                                        </div>
                                    </div>
                                </Draggable>
                            ))}

                    {/* Draggable Stickers Layer */}
                    {!isAddingText && stickers.map((s, i) => {
                        const isActive = activeStickerId === s.id;
                        return (
                            /* @ts-ignore */
                            <Draggable
                                key={s.id}
                                cancel=".resize-handle, button, input"
                                defaultPosition={{ x: s.x, y: s.y }}
                                onStart={() => {
                                    setIsDraggingSticker(true);
                                    setActiveStickerId(s.id);
                                }}
                                onStop={(_e: DraggableEvent, data: DraggableData) => {
                                    setIsDraggingSticker(false);
                                    const rect = previewContainerRef.current?.getBoundingClientRect();
                                    const nx = rect && rect.width > 0 ? Number(((data.x / rect.width) * 100).toFixed(2)) : undefined;
                                    const ny = rect && rect.height > 0 ? Number(((data.y / rect.height) * 100).toFixed(2)) : undefined;
                                    const newStickers = [...stickers];
                                    newStickers[i] = { ...newStickers[i], x: data.x, y: data.y, nx, ny };
                                    
                                    if (rect) {
                                        if (data.y > (rect.height / 2) - (rect.height * 0.2)) {
                                            setStickers(stickers.filter(st => st.id !== s.id));
                                            if (activeStickerId === s.id) setActiveStickerId(null);
                                            return;
                                        }
                                    }
                                    setStickers(newStickers);
                                }}
                            >
                                <div 
                                    className="absolute top-1/2 left-1/2 cursor-move inline-block group select-none transition-transform duration-75"
                                    style={{ zIndex: isActive ? 40 : 22, willChange: 'transform' }}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveStickerId(s.id);
                                    }}
                                    onDoubleClick={(e) => {
                                        e.stopPropagation();
                                        const nextScale = (s.scale || 1) >= 2.5 ? 1.0 : (s.scale || 1) + 0.5;
                                        const newStickers = [...stickers];
                                        newStickers[i] = { ...newStickers[i], scale: nextScale };
                                        setStickers(newStickers);
                                    }}
                                    onWheel={(e) => {
                                        e.stopPropagation();
                                        const delta = e.deltaY < 0 ? 0.1 : -0.1;
                                        const newScale = Math.max(0.4, Math.min(4.0, (s.scale || 1) + delta));
                                        const newStickers = [...stickers];
                                        newStickers[i] = { ...newStickers[i], scale: parseFloat(newScale.toFixed(2)) };
                                        setStickers(newStickers);
                                    }}
                                >
                                    {/* Active Highlight Bounding Box & Corner Scale Handles */}
                                    {isActive && (
                                        <>
                                            
                                            {/* 4 Corner Resize Drag Handles */}
                                            {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((corner) => {
                                                const posClass = 
                                                    corner === 'top-left' ? '-top-4 -left-4 cursor-nwse-resize' :
                                                    corner === 'top-right' ? '-top-4 -right-4 cursor-nesw-resize' :
                                                    corner === 'bottom-left' ? '-bottom-4 -left-4 cursor-nesw-resize' :
                                                    '-bottom-4 -right-4 cursor-nwse-resize';
                                                
                                                return (
                                                    <div
                                                        key={corner}
                                                        className={`resize-handle absolute w-6 h-6 rounded-full bg-[#e1306c] border-2 border-white shadow-xl z-50 hover:scale-150 active:scale-125 transition-all flex items-center justify-center ${posClass}`}
                                                        onPointerDown={(pe) => {
                                                             pe.stopPropagation();
                                                             pe.preventDefault();
                                                             const handleEl = pe.currentTarget as HTMLElement;
                                                             const stickerContainer = handleEl.parentElement;
                                                             if (!stickerContainer) return;

                                                             const rect = stickerContainer.getBoundingClientRect();
                                                             const centerX = rect.left + rect.width / 2;
                                                             const centerY = rect.top + rect.height / 2;
                                                             
                                                             const initialDist = Math.hypot(pe.clientX - centerX, pe.clientY - centerY) || 1;
                                                             const startScale = s.scale || 1;

                                                             const onPointerMove = (moveEv: PointerEvent) => {
                                                                 const currentDist = Math.hypot(moveEv.clientX - centerX, moveEv.clientY - centerY);
                                                                 const scaleFactor = currentDist / initialDist;
                                                                 const updatedScale = Math.max(0.3, Math.min(5.0, startScale * scaleFactor));
                                                                 setStickers(prev => {
                                                                     const updated = [...prev];
                                                                     if (updated[i]) updated[i] = { ...updated[i], scale: parseFloat(updatedScale.toFixed(2)) };
                                                                     return updated;
                                                                 });
                                                             };

                                                             const onPointerUp = () => {
                                                                 window.removeEventListener('pointermove', onPointerMove);
                                                                 window.removeEventListener('pointerup', onPointerUp);
                                                             };

                                                             window.addEventListener('pointermove', onPointerMove);
                                                             window.addEventListener('pointerup', onPointerUp);
                                                         }}
                                                    >
                                                        <div className="w-1.5 h-1.5 rounded-full bg-white" />
                                                    </div>
                                                );
                                            })}
                                        </>
                                    )}

                                    {/* Quick Controls Bar Above Active Sticker */}
                                    {isActive && (
                                        <div 
                                            className="absolute -top-12 left-1/2 -translate-x-1/2 bg-black/90 backdrop-blur-xl border border-white/20 text-white px-2.5 py-1 rounded-full shadow-2xl flex items-center gap-2 z-50 animate-in fade-in slide-in-from-bottom-2"
                                            onClick={(e) => e.stopPropagation()}
                                            onMouseDown={(e) => e.stopPropagation()}
                                            onTouchStart={(e) => e.stopPropagation()}
                                        >
                                            <button 
                                                onClick={() => {
                                                    setStickers(stickers.filter(st => st.id !== s.id));
                                                    setActiveStickerId(null);
                                                }}
                                                className="px-2.5 py-1 rounded-full bg-red-500/30 hover:bg-red-500/50 text-red-300 font-bold text-xs flex items-center gap-1 transition-all cursor-pointer"
                                                title="Delete Sticker"
                                            >
                                                <Trash2 size={13} />
                                                <span>Remove</span>
                                            </button>
                                        </div>
                                    )}

                                    {/* Sticker Rendering Layer */}
                                    <div style={{ transform: `translate(-50%, -50%) scale(${s.scale || 1})`, transformOrigin: 'center center' }}>
                                        {/* Transparent GIPHY / Image Sticker */}
                                        {(s.type === 'giphy' || s.type === 'image') && s.imageUrl && (
                                            <img 
                                                src={s.imageUrl} 
                                                alt={s.content} 
                                                className="max-w-[180px] max-h-[180px] object-contain filter drop-shadow-[0_6px_16px_rgba(0,0,0,0.6)] pointer-events-none select-none"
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

                                        {/* 💬 Question Box Widget */}
                                        {s.type === 'question' && (
                                            <div className="w-[240px] rounded-2xl overflow-hidden shadow-2xl border border-white/30 whitespace-normal">
                                                <div className={`bg-gradient-to-r ${s.bgColor || 'from-[#833ab4] via-[#fd1d1d] to-[#fcb045]'} p-3 text-white font-extrabold text-xs text-center flex flex-col items-center gap-1`}>
                                                    <MessageSquareText size={18} />
                                                    <span>{s.content}</span>
                                                </div>
                                                <div className="bg-white p-2.5 text-center text-gray-400 text-[11px] font-semibold">
                                                    {s.subtext || 'Type something...'}
                                                </div>
                                            </div>
                                        )}

                                        {/* 😍 Emoji Reaction Slider Widget */}
                                        {s.type === 'slider' && (
                                            <div className="w-[240px] bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 p-3 rounded-2xl text-white shadow-2xl border border-white/30 flex flex-col gap-2">
                                                <div className="font-extrabold text-xs text-center">{s.content}</div>
                                                <div className="bg-black/30 backdrop-blur-md rounded-full h-6 px-2 flex items-center relative">
                                                    <div className="w-full bg-white/30 h-1.5 rounded-full relative">
                                                        <div className="absolute right-2 -top-2.5 text-lg">
                                                            {s.extraData?.emoji || '😍'}
                                                        </div>
                                                    </div>
                                                </div>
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
                            </Draggable>
                        );
                    })}

                    {/* Trash Zone */}
                    {(isDraggingText || isDraggingSticker) && (
                        <div className="absolute bottom-12 left-1/2 -translate-x-1/2 bg-red-500/90 backdrop-blur-md text-white p-4 rounded-full shadow-[0_0_30px_rgba(239,68,68,0.8)] z-50 animate-in fade-in slide-in-from-bottom-10 pointer-events-none">
                            <Trash2 size={32} />
                        </div>
                    )}

                            {/* Text Editing Mode */}
                            {isAddingText && (
                                <div className="absolute inset-0 bg-black/70 z-50 flex flex-col items-center justify-center backdrop-blur-sm">
                                    
                                    {/* Style & Font Pills */}
                                    <div className="absolute top-[max(4.5rem,calc(env(safe-area-inset-top,0px)+3.8rem))] left-0 right-0 flex flex-col items-center gap-2.5 px-4 pointer-events-auto">
                                        <div className="flex items-center gap-2">
                                            <button 
                                                onClick={() => setCurrentBgStyle(prev => prev === 'plain' ? 'highlight' : (prev === 'highlight' ? 'neon' : 'plain'))}
                                                className="text-white bg-white/20 hover:bg-white/30 backdrop-blur-md px-3.5 py-1.5 rounded-full text-xs font-bold border border-white/25 transition-all"
                                            >
                                                {currentBgStyle === 'plain' ? 'Aa Plain' : (currentBgStyle === 'highlight' ? 'Aa Highlight' : 'Aa Neon')}
                                            </button>
                                        </div>
                                        <div className="flex items-center gap-2 overflow-x-auto max-w-full no-scrollbar py-0.5">
                                            {FONT_OPTIONS.map((fontOpt) => (
                                                <button
                                                    key={fontOpt.value}
                                                    type="button"
                                                    onClick={() => setCurrentFont(fontOpt.value)}
                                                    className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap border transition-all cursor-pointer ${
                                                        currentFont === fontOpt.value
                                                            ? 'bg-white text-black border-white shadow-md'
                                                            : 'bg-black/50 text-white/85 border-white/20 hover:bg-white/20'
                                                    }`}
                                                    style={{ fontFamily: fontOpt.value }}
                                                >
                                                    {fontOpt.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Size Slider */}
                                    <div className="absolute left-6 top-1/2 -translate-y-1/2 flex flex-col items-center justify-center h-48 w-10 bg-black/50 rounded-full backdrop-blur-md pointer-events-auto">
                                        <span className="text-white/70 text-[10px] font-bold mb-16">SIZE</span>
                                        <input 
                                            type="range" min="0.5" max="2.5" step="0.1" 
                                            value={currentScale} onChange={(e) => setCurrentScale(parseFloat(e.target.value))}
                                            className="w-32 h-1 accent-white origin-center -rotate-90"
                                        />
                                    </div>

                                    <textarea
                                        autoFocus
                                        value={currentText}
                                        onChange={(e) => setCurrentText(e.target.value)}
                                        className="bg-transparent border-none outline-none text-center font-bold resize-none w-full px-4"
                                        style={{ 
                                            color: currentBgStyle === 'highlight' ? (currentColor === 'white' ? 'black' : 'white') : currentColor,
                                            backgroundColor: currentBgStyle === 'highlight' ? currentColor : 'transparent',
                                            textShadow: currentBgStyle === 'neon' ? `0 0 10px ${currentColor}, 0 0 20px ${currentColor}, 0 0 30px ${currentColor}` : (currentBgStyle === 'plain' ? '0px 2px 15px rgba(0,0,0,0.8)' : 'none'),
                                            fontSize: `clamp(${1.5 * currentScale}rem, ${6 * currentScale}vw, ${3 * currentScale}rem)`,
                                            fontFamily: currentFont,
                                            minHeight: '150px',
                                            borderRadius: currentBgStyle === 'highlight' ? '12px' : '0',
                                        }}
                                        placeholder="Type something..."
                                    />
                                    <div className={`absolute ${isKeyboardOpen ? 'bottom-3' : 'bottom-28 sm:bottom-32'} flex gap-3.5 bg-black/60 p-2.5 rounded-full backdrop-blur-md overflow-x-auto max-w-[90%] no-scrollbar border border-white/15`}>
                                        {['white', 'black', '#ff3b30', '#ff2d55', '#34c759', '#007aff', '#ffcc00', '#ff9500', '#af52de'].map(color => (
                                            <button
                                                key={color}
                                                onClick={() => setCurrentColor(color)}
                                                className={`w-8 h-8 rounded-full border-2 flex-shrink-0 transition-transform ${currentColor === color ? 'border-white scale-125' : 'border-transparent'}`}
                                                style={{ backgroundColor: color }}
                                            />
                                        ))}
                                    </div>
                                    <button 
                                        onClick={() => {
                                            if (currentText.trim()) {
                                                setTexts([...texts, { 
                                                    id: Date.now().toString(), 
                                                    text: currentText, 
                                                    color: currentColor, 
                                                    fontFamily: currentFont,
                                                    bgStyle: currentBgStyle,
                                                    scale: currentScale,
                                                    x: 0, 
                                                    y: 0,
                                                    nx: 0,
                                                    ny: 0
                                                }]);
                                            }
                                            setCurrentText('');
                                            setIsAddingText(false);
                                        }}
                                        className="absolute top-[max(1.5rem,env(safe-area-inset-top,0px))] right-6 text-white font-bold bg-white/20 px-5 py-2 rounded-full hover:bg-white/30 transition-all"
                                    >
                                        Done
                                    </button>
                                </div>
                            )}

                            {/* Freehand Brush HUD */}
                            {isDrawingMode && !isAddingText && (
                                <>
                                    <div className="absolute top-[max(1.25rem,env(safe-area-inset-top,0px))] right-4 z-50 flex items-center gap-2 pointer-events-auto">
                                        {strokes.length > 0 && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => setStrokes(prev => prev.slice(0, -1))}
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white text-xs font-bold border border-white/20 backdrop-blur-md cursor-pointer"
                                                >
                                                    <Undo2 size={14} /> Undo
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setStrokes([])}
                                                    className="px-3 py-1.5 rounded-full bg-black/60 hover:bg-red-600/80 text-white text-xs font-bold border border-white/20 backdrop-blur-md cursor-pointer"
                                                >
                                                    Clear
                                                </button>
                                            </>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setIsDrawingMode(false)}
                                            className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-extrabold shadow-lg cursor-pointer"
                                        >
                                            Done
                                        </button>
                                    </div>
                                    <div className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom,0px))] left-4 right-4 z-50 flex flex-col items-center gap-3 pointer-events-auto">
                                        <div className="flex items-center gap-3 bg-black/70 backdrop-blur-md px-4 py-2 rounded-full border border-white/15">
                                            {[4, 8, 14].map((sz) => (
                                                <button
                                                    key={sz}
                                                    type="button"
                                                    onClick={() => setBrushSize(sz)}
                                                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${brushSize === sz ? 'bg-white/25 scale-110 ring-1 ring-white' : 'opacity-70'}`}
                                                    title={`Brush size ${sz}`}
                                                >
                                                    <span className="rounded-full bg-white block" style={{ width: sz + 2, height: sz + 2 }} />
                                                </button>
                                            ))}
                                            <div className="w-px h-5 bg-white/20 mx-1" />
                                            <div className="flex items-center gap-2 overflow-x-auto max-w-[200px] sm:max-w-xs no-scrollbar">
                                                {['#ffffff', '#000000', '#ff3b30', '#ff2d55', '#34c759', '#007aff', '#ffcc00', '#ff9500', '#af52de'].map((color) => (
                                                    <button
                                                        key={color}
                                                        type="button"
                                                        onClick={() => setBrushColor(color)}
                                                        className={`w-7 h-7 rounded-full border-2 flex-shrink-0 transition-transform ${brushColor === color ? 'border-white scale-115' : 'border-transparent'}`}
                                                        style={{ backgroundColor: color }}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </>
                            )}
                </div>

                {/* Story Music Studio Modal */}
                {isSelectingMusic && (
                    <StoryMusicStudio
                        currentMusic={customMusicData}
                        onSelectMusic={(music) => {
                            setCustomMusicData(music);
                            if (music) {
                                setSelectedMusic(music.id);
                            } else {
                                setSelectedMusic('none');
                            }
                        }}
                        onClose={() => setIsSelectingMusic(false)}
                    />
                )}

                {/* Story Sticker & Emoji Picker Modal */}
                {isSelectingSticker && (
                    <StoryStickerPicker
                        onSelectSticker={(item: StickerItem) => {
                            const newStickerId = Date.now().toString();
                            setStickers([
                                ...stickers,
                                {
                                    id: newStickerId,
                                    type: item.type,
                                    content: item.content,
                                    subtext: item.subtext,
                                    bgColor: item.bgColor,
                                    textColor: item.textColor,
                                    extraData: item.extraData,
                                    imageUrl: item.imageUrl,
                                    x: 0,
                                    y: 0,
                                    scale: 1
                                }
                            ]);
                            setActiveStickerId(newStickerId);
                            setIsSelectingSticker(false);
                        }}
                        onClose={() => setIsSelectingSticker(false)}
                    />
                )}

                {/* Filters & Actions Overlay */}
                <div className="absolute bottom-0 left-0 right-0 px-5 pt-20 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-black/90 via-black/60 to-transparent z-10 pointer-events-none">
                    <div className="pointer-events-auto">
                        {!isSlideshow && !isTextOnly && !isVideoStory && !isAddingText && !isDrawingMode && (
                            <div className="mb-5 flex flex-col gap-4">
                                {/* Filters Carousel */}
                                <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar px-1">
                                    {STORY_FILTERS.map(f => (
                                        <div 
                                            key={f.name}
                                            onClick={() => setActiveFilter(f.filter)}
                                            className={`flex flex-col items-center gap-2 cursor-pointer flex-shrink-0 group`}
                                        >
                                            <div className={`w-[60px] h-[60px] rounded-full overflow-hidden border-[3px] transition-all duration-300 ${activeFilter === f.filter ? 'border-white scale-110 shadow-lg shadow-white/20' : 'border-transparent ring-1 ring-white/30 opacity-70 group-hover:opacity-100'}`}>
                                                <img 
                                                    src={storyPreviewUrls[0]} 
                                                    alt={`${f.name || 'Story'} filter preview`}
                                                    className="w-full h-full object-cover"
                                                    style={{ filter: f.filter !== 'none' ? f.filter : 'none' }}
                                                />
                                            </div>
                                            <span className={`text-[11px] font-medium transition-colors ${activeFilter === f.filter ? 'text-white font-bold drop-shadow-md' : 'text-white/80 drop-shadow-sm'}`}>
                                                {f.name}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {!isAddingText && !isDrawingMode && (
                            <div className="space-y-3">
                                {/* Audience Toggle Pills */}
                                <div className="flex items-center justify-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setAudience('all')}
                                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                            audience === 'all'
                                                ? 'bg-white text-black border-white shadow-md'
                                                : 'bg-black/50 text-white/80 border-white/20 hover:bg-white/15'
                                        }`}
                                    >
                                        <Globe size={13} /> Your Story
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setAudience('connections')}
                                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                            audience === 'connections'
                                                ? 'bg-emerald-500 text-white border-emerald-400 shadow-lg shadow-emerald-500/30'
                                                : 'bg-black/50 text-white/80 border-white/20 hover:bg-white/15'
                                        }`}
                                    >
                                        <Users size={13} /> Connections Only
                                    </button>
                                </div>

                                <button 
                                    onClick={applyFilterAndUpload}
                                    disabled={isUploadingStory}
                                    className="w-full py-4 rounded-full bg-white text-black font-bold text-lg hover:bg-gray-200 transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(255,255,255,0.2)] cursor-pointer"
                                >
                                    {isUploadingStory ? (
                                        <>
                                            <div className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                                            Processing...
                                        </>
                                    ) : (
                                        <>{audience === 'connections' ? 'Share with Connections' : 'Add to Story'} {'>'}</>
                                    )}
                                </button>
                            </div>
                        )}
                    </div>
                </div>

            </div>
        </div>
    );

    if (mounted && typeof document !== 'undefined') {
        return createPortal(content, document.body);
    }
    return content;
}
