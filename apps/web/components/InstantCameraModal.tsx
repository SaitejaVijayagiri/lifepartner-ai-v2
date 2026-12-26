'use client';

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Camera, RefreshCw, X, Sparkles, Send, Upload, Image as ImageIcon, Zap, Check, Music } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';
import { useVisualViewport } from '@/lib/useVisualViewport';

interface InstantCameraModalProps {
    onClose: () => void;
    onSuccess: () => void;
    recipientId?: string;
    recipientName?: string;
    initialMusicTrack?: { title: string; artist: string; coverUrl: string; audioUrl: string } | null;
}

const FILTERS = [
    { name: 'Normal', filter: 'none' },
    { name: 'Warm 🌅', filter: 'sepia(0.2) saturate(1.2)' },
    { name: 'Vibrant ✨', filter: 'saturate(1.4) contrast(1.1)' },
    { name: 'B&W 📸', filter: 'grayscale(1) contrast(1.2)' },
    { name: 'Glam 🌸', filter: 'brightness(1.1) saturate(1.1) contrast(0.95)' },
    { name: 'Vintage 🎞️', filter: 'sepia(0.3) contrast(1.1) brightness(0.95)' }
];

export default function InstantCameraModal({
    onClose,
    onSuccess,
    recipientId,
    recipientName,
    initialMusicTrack = null
}: InstantCameraModalProps) {
    const toast = useToast();
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [stream, setStream] = useState<MediaStream | null>(null);
    const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
    const [capturedImage, setCapturedImage] = useState<string | null>(null);
    const [caption, setCaption] = useState('');
    const [selectedFilter, setSelectedFilter] = useState('none');
    const [selectedMusicTrack, setSelectedMusicTrack] = useState<{ title: string; artist: string; coverUrl: string; audioUrl: string } | null>(initialMusicTrack);
    const [isUploading, setIsUploading] = useState(false);
    const isSubmittingRef = useRef(false);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [cameraReady, setCameraReady] = useState(false);
    const [zoom, setZoom] = useState<number>(1);
    const { isMobile: isViewportMobile, isKeyboardOpen, viewportHeight, viewportTop } = useVisualViewport();

    const touchStartDistRef = useRef<number | null>(null);
    const touchStartZoomRef = useRef<number>(1);

    // Apply hardware camera zoom if supported by device
    useEffect(() => {
        if (!stream) return;
        const track = stream.getVideoTracks()[0];
        if (track) {
            const capabilities = (track.getCapabilities?.() || {}) as any;
            if (capabilities.zoom) {
                const targetZoom = Math.min(zoom, capabilities.zoom.max || 3);
                track.applyConstraints({
                    advanced: [{ zoom: targetZoom }]
                } as any).catch(err => console.log('[InstantCamera] Hardware zoom constraint notice:', err));
            }
        }
    }, [zoom, stream]);

    // Touch pinch gesture handler
    const handleTouchStart = (e: React.TouchEvent) => {
        if (e.touches.length === 2) {
            const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            touchStartDistRef.current = dist;
            touchStartZoomRef.current = zoom;
        }
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        if (e.touches.length === 2 && touchStartDistRef.current) {
            const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            const ratio = dist / touchStartDistRef.current;
            const newZoom = Math.min(3.5, Math.max(1, touchStartZoomRef.current * ratio));
            setZoom(Number(newZoom.toFixed(1)));
        }
    };

    const handleTouchEnd = () => {
        touchStartDistRef.current = null;
    };

    // Initialize camera stream
    useEffect(() => {
        let currentStream: MediaStream | null = null;

        async function startCamera() {
            if (capturedImage) return; // Don't restart camera if already captured photo

            try {
                setCameraError(null);
                setCameraReady(false);
                if (stream) {
                    stream.getTracks().forEach(track => track.stop());
                }

                const newStream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: facingMode,
                        width: { ideal: 1080 },
                        height: { ideal: 1920 }
                    },
                    audio: false
                });

                currentStream = newStream;
                setStream(newStream);

                if (videoRef.current) {
                    videoRef.current.srcObject = newStream;
                    setCameraReady(true);
                }
            } catch (err: any) {
                console.warn('[InstantCamera] Camera access failed:', err);
                setCameraReady(false);
                setCameraError('Unable to access camera. You can upload a photo from your gallery instead.');
            }
        }

        startCamera();

        return () => {
            if (currentStream) {
                currentStream.getTracks().forEach(track => track.stop());
            }
        };
    }, [facingMode, capturedImage]);

    // Flip front/back camera
    const toggleCamera = () => {
        setFacingMode(prev => (prev === 'user' ? 'environment' : 'user'));
    };

    // Take snapshot from video stream
    const takeSnap = () => {
        if (!videoRef.current || !stream || !cameraReady || cameraError) return;

        const video = videoRef.current;
        const canvas = canvasRef.current || document.createElement('canvas');
        canvas.width = video.videoWidth || 720;
        canvas.height = video.videoHeight || 1280;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Calculate zoom crop box
        const sw = canvas.width / zoom;
        const sh = canvas.height / zoom;
        const sx = (canvas.width - sw) / 2;
        const sy = (canvas.height - sh) / 2;

        ctx.save();
        // Handle mirror flipping for selfie camera
        if (facingMode === 'user') {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
        }

        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        ctx.restore();

        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

        setCapturedImage(dataUrl);

        // Stop stream once snapshot is taken
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            setStream(null);
        }
    };

    // Handle File Upload Fallback
    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 20 * 1024 * 1024) {
            toast.error('File size exceeds 20MB limit.');
            e.target.value = '';
            return;
        }

        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            try {
                const canvas = document.createElement('canvas');
                let { width, height } = img;
                const maxDim = 1280;
                if (width > maxDim || height > maxDim) {
                    const ratio = Math.min(maxDim / width, maxDim / height);
                    width = Math.round(width * ratio);
                    height = Math.round(height * ratio);
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(img, 0, 0, width, height);
                    const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    setCapturedImage(compressedDataUrl);
                } else {
                    const reader = new FileReader();
                    reader.onload = (event) => {
                        if (event.target?.result) setCapturedImage(event.target.result as string);
                    };
                    reader.readAsDataURL(file);
                }
            } catch (_) {
                const reader = new FileReader();
                reader.onload = (event) => {
                    if (event.target?.result) setCapturedImage(event.target.result as string);
                };
                reader.readAsDataURL(file);
            }
            if (stream) {
                stream.getTracks().forEach(track => track.stop());
                setStream(null);
            }
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            toast.error('Failed to process image file.');
        };
        img.src = url;
        e.target.value = '';
    };

    // Retake snap
    const retakeSnap = () => {
        setCapturedImage(null);
        setCaption('');
        setSelectedFilter('none');
        setZoom(1);
    };

    const renderFilteredDataUrl = (sourceUrl: string, filterCss: string): Promise<string> => {
        if (!filterCss || filterCss === 'none') return Promise.resolve(sourceUrl);
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = img.naturalWidth || img.width || 720;
                    canvas.height = img.naturalHeight || img.height || 1280;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) return resolve(sourceUrl);
                    ctx.filter = filterCss;
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    resolve(canvas.toDataURL('image/jpeg', 0.85));
                } catch {
                    resolve(sourceUrl);
                }
            };
            img.onerror = () => resolve(sourceUrl);
            img.src = sourceUrl;
        });
    };

    // Post / Send Instant Snap
    const submitInstant = async () => {
        if (!capturedImage || isUploading || isSubmittingRef.current) return;
        isSubmittingRef.current = true;
        setIsUploading(true);
        try {
            const finalCaption = selectedMusicTrack
                ? `${caption.trim()} [🎵 ${selectedMusicTrack.title} - ${selectedMusicTrack.artist}]`.trim()
                : caption.trim();
            const mediaPayload = await renderFilteredDataUrl(capturedImage, selectedFilter);

            const res = await api.post('/instants', {
                mediaUrl: mediaPayload,
                caption: finalCaption,
                receiverId: recipientId || null
            });

            if (res?.success) {
                toast.success(recipientName ? `Instant Snap sent to ${recipientName}! ⚡` : 'Instant Snap posted! ⚡');
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new Event('instant:created'));
                }
                onSuccess();
                onClose();
            } else {
                toast.error(res?.error || 'Failed to send Instant Snap.');
            }
        } catch (err: any) {
            console.error('[InstantCamera] Upload error:', err);
            toast.error(err.message || 'Failed to send Instant Snap.');
        } finally {
            isSubmittingRef.current = false;
            setIsUploading(false);
        }
    };

    const [mounted, setMounted] = useState(false);
    useEffect(() => { setMounted(true); }, []);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    const content = (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={recipientName ? `Instant snap camera for ${recipientName}` : 'Instant snap camera'}
            style={isViewportMobile && isKeyboardOpen && viewportHeight > 0 ? { height: viewportHeight, top: viewportTop, bottom: 'auto' } : undefined}
            className="fixed inset-0 z-[99990] w-full h-[100dvh] flex flex-col justify-between bg-black overflow-hidden select-none animate-in fade-in duration-200"
        >
            <div className="relative w-full h-full flex-1 bg-slate-950 overflow-hidden flex flex-col">
                {/* Header */}
                <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top,0px))] bg-gradient-to-b from-black/80 via-black/40 to-transparent text-white">
                    <div className="flex items-center space-x-2">
                        <span className="flex items-center justify-center w-8 h-8 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40">
                            <Zap className="w-4 h-4 fill-amber-400" />
                        </span>
                        <div>
                            <h3 className="font-bold text-sm leading-tight text-slate-100">
                                {recipientName ? `Snap to ${recipientName}` : 'Instant Snap'}
                            </h3>
                            <p className="text-[10px] text-amber-300 font-medium">View Once • 24h Expire</p>
                        </div>
                    </div>

                    <button
                        type="button"
                        aria-label="Close camera"
                        onClick={onClose}
                        className="h-9 w-9 flex items-center justify-center rounded-full bg-slate-800/80 hover:bg-slate-700 text-white transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {selectedMusicTrack && (
                    <div className={`absolute ${capturedImage ? 'top-28' : 'top-[max(4rem,calc(env(safe-area-inset-top,0px)+3rem))]'} left-4 z-30 flex items-center gap-2 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full border border-amber-500/40 text-amber-300 text-xs font-bold shadow-lg animate-pulse`}>
                        <Music size={14} className="text-amber-400" />
                        <span className="truncate max-w-[180px]">{selectedMusicTrack.title} • {selectedMusicTrack.artist}</span>
                        <button
                            onClick={() => setSelectedMusicTrack(null)}
                            className="p-0.5 hover:text-white rounded-full ml-1"
                            title="Remove Music"
                        >
                            <X size={12} />
                        </button>
                    </div>
                )}

                {/* View Finder / Captured Image Display */}
                <div
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    className="relative flex-1 bg-black flex items-center justify-center overflow-hidden touch-none"
                >
                    {capturedImage ? (
                        <div className="relative w-full h-full flex items-center justify-center bg-black">
                            <img
                                src={capturedImage}
                                alt="Captured Snap"
                                style={{ filter: selectedFilter }}
                                className="w-full h-full object-cover"
                            />
                            {caption && (
                                <div className="absolute bottom-20 inset-x-4 bg-black/60 backdrop-blur-md px-4 py-2 rounded-2xl text-center text-white text-sm font-medium border border-white/10 shadow-lg">
                                    {caption}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="relative w-full h-full flex items-center justify-center bg-slate-900 overflow-hidden">
                            {cameraError ? (
                                <div className="px-6 text-center text-slate-300 space-y-4">
                                    <Camera className="w-12 h-12 mx-auto text-slate-500" />
                                    <p className="text-sm text-slate-400">{typeof cameraError === 'string' ? cameraError : (((cameraError as any)?.message) || 'Camera error')}</p>
                                    <button
                                        onClick={() => fileInputRef.current?.click()}
                                        className="px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-pink-500 text-white text-xs font-semibold shadow-md flex items-center justify-center space-x-2 mx-auto"
                                    >
                                        <ImageIcon className="w-4 h-4" />
                                        <span>Choose Photo from Device</span>
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <video
                                        ref={videoRef}
                                        autoPlay
                                        playsInline
                                        muted
                                        onLoadedMetadata={() => setCameraReady(true)}
                                        style={{
                                            filter: selectedFilter,
                                            transform: `${facingMode === 'user' ? 'scaleX(-1)' : ''} scale(${zoom})`,
                                            transformOrigin: 'center center',
                                            transition: 'transform 0.1s ease-out'
                                        }}
                                        className="w-full h-full object-cover"
                                    />

                                    {/* Quick Zoom Pill Selector */}
                                    <div className="absolute bottom-4 inset-x-0 z-20 flex items-center justify-center space-x-2">
                                        {[1, 1.5, 2, 3].map(z => (
                                            <button
                                                key={z}
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setZoom(z);
                                                }}
                                                className={`w-9 h-9 rounded-full text-xs font-bold transition-all shadow-lg flex items-center justify-center ${
                                                    zoom === z
                                                        ? 'bg-amber-400 text-slate-950 scale-110 shadow-amber-500/30'
                                                        : 'bg-black/60 text-white hover:bg-black/80 border border-white/20'
                                                }`}
                                            >
                                                {z}x
                                            </button>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    <canvas ref={canvasRef} className="hidden" />

                    {/* Filter Selector Bar (when photo taken) */}
                    {capturedImage && (
                        <div className="absolute top-16 inset-x-0 z-10 flex items-center justify-start space-x-2 px-4 py-2 overflow-x-auto no-scrollbar bg-black/40 backdrop-blur-sm">
                            {FILTERS.map(f => (
                                <button
                                    key={f.name}
                                    onClick={() => setSelectedFilter(f.filter)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                                        selectedFilter === f.filter
                                            ? 'bg-amber-500 text-black font-semibold ring-2 ring-amber-300 shadow-md'
                                            : 'bg-black/50 text-white hover:bg-black/80'
                                    }`}
                                >
                                    {f.name}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Hidden File Input */}
                <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/jpeg,image/png,image/webp,image/jpg,image/*"
                    onChange={handleFileSelect}
                    className="hidden"
                />

                {/* Footer Controls */}
                <div className={`relative z-20 px-4 pt-4 ${isKeyboardOpen ? 'pb-4' : 'pb-[max(1rem,env(safe-area-inset-bottom,0px))]'} bg-slate-950 border-t border-slate-900 flex flex-col space-y-3`}>
                    {capturedImage ? (
                        <>
                            {/* Caption Input */}
                            <input
                                type="text"
                                value={caption}
                                onChange={e => setCaption(e.target.value)}
                                placeholder="Add a caption..."
                                maxLength={100}
                                className="w-full px-4 py-2.5 rounded-2xl bg-slate-900 border border-slate-800 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-amber-500/60"
                            />

                            <div className="flex items-center justify-between space-x-3 pt-1">
                                <button
                                    onClick={retakeSnap}
                                    disabled={isUploading}
                                    className="flex-1 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center justify-center space-x-2 transition-colors border border-slate-800"
                                >
                                    <RefreshCw className="w-4 h-4" />
                                    <span>Retake</span>
                                </button>

                                <button
                                    onClick={submitInstant}
                                    disabled={isUploading}
                                    className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-amber-500 via-rose-500 to-pink-600 hover:from-amber-600 hover:to-pink-700 text-white text-xs font-bold flex items-center justify-center space-x-2 transition-all shadow-lg shadow-amber-500/25 active:scale-95 disabled:opacity-50"
                                >
                                    {isUploading ? (
                                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <>
                                            <Send className="w-4 h-4" />
                                            <span>Send Snap ⚡</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </>
                    ) : (
                        <div className="flex items-center justify-around py-2">
                            {/* Gallery Pick Button */}
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="p-3 rounded-full bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-slate-800"
                                title="Upload Photo"
                            >
                                <ImageIcon className="w-6 h-6" />
                            </button>

                            {/* Shutter Capture Button */}
                            <button
                                onClick={takeSnap}
                                disabled={!stream || !cameraReady || Boolean(cameraError)}
                                className="relative group p-1.5 rounded-full border-4 border-amber-500 hover:border-amber-400 transition-all active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
                            >
                                <span className="block w-14 h-14 rounded-full bg-gradient-to-tr from-amber-400 to-rose-500 group-hover:scale-95 transition-transform" />
                            </button>

                            {/* Camera Switcher Button */}
                            <button
                                onClick={toggleCamera}
                                className="p-3 rounded-full bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-slate-800"
                                title="Flip Camera"
                            >
                                <RefreshCw className="w-6 h-6" />
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );

    if (mounted && typeof document !== 'undefined') {
        return createPortal(content, document.body);
    }
    return content;
}
