'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import {
    BadgeCheck,
    Clock,
    AlertCircle,
    Camera,
    ShieldCheck,
    RefreshCw,
    X,
    Loader2,
    CheckCircle2,
    SunMedium,
    Lock
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';

interface ChallengeData {
    challengeToken: string;
    poseId: string;
    instruction: string;
    shortLabel: string;
    hint: string;
    expiresAt: string;
    hasRealProfilePhoto?: boolean;
}

function analyzeFrameQuality(canvas: HTMLCanvasElement): { ok: boolean; warning?: string } {
    try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return { ok: true };
        const w = canvas.width;
        const h = canvas.height;
        if (w < 320 || h < 320) {
            return { ok: false, warning: 'Image resolution is too low. Move closer to the camera.' };
        }
        // Sample central face region (50% x 60%) for lighting quality
        const sx = Math.floor(w * 0.25);
        const sy = Math.floor(h * 0.2);
        const sw = Math.max(1, Math.floor(w * 0.5));
        const sh = Math.max(1, Math.floor(h * 0.6));
        const sample = ctx.getImageData(sx, sy, sw, sh).data;
        let lumaSum = 0;
        let pixels = 0;
        for (let i = 0; i < sample.length; i += 16) {
            lumaSum += 0.299 * sample[i] + 0.587 * sample[i + 1] + 0.114 * sample[i + 2];
            pixels++;
        }
        const avgLuma = pixels > 0 ? lumaSum / pixels : 128;
        if (avgLuma < 40) {
            return { ok: false, warning: 'Too dark — move toward a light source or turn on a room light.' };
        }
        if (avgLuma > 235) {
            return { ok: false, warning: 'Too bright / harsh backlight — turn away from direct light.' };
        }
        return { ok: true };
    } catch {
        return { ok: true };
    }
}

function compressImageToDataUrl(file: File, maxDimension = 960): Promise<{ dataUrl: string; qualityWarning?: string }> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the selected image file.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Invalid image file. Please capture a valid photo.'));
            img.onload = () => {
                const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
                const width = Math.max(1, Math.round(img.width * scale));
                const height = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve({ dataUrl: String(reader.result || '') });
                    return;
                }
                ctx.drawImage(img, 0, 0, width, height);
                const qc = analyzeFrameQuality(canvas);
                resolve({
                    dataUrl: canvas.toDataURL('image/jpeg', 0.85),
                    qualityWarning: qc.ok ? undefined : qc.warning
                });
            };
            img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
    });
}

interface RequestVerificationButtonProps {
    className?: string;
    onVerifiedChange?: (isVerified: boolean) => void;
}

export default function RequestVerificationButton({
    className = '',
    onVerifiedChange
}: RequestVerificationButtonProps) {
    const [status, setStatus] = useState<'IDLE' | 'PENDING' | 'REJECTED' | 'APPROVED'>('IDLE');
    const [loading, setLoading] = useState(true);
    const [modalOpen, setModalOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitStage, setSubmitStage] = useState('');
    const [consentAccepted, setConsentAccepted] = useState(true);

    // 2-step live selfie flow: 'intro' -> 'frame1' (neutral) -> 'frame2' (pose) -> 'review'
    const [step, setStep] = useState<'intro' | 'frame1' | 'frame2' | 'review'>('intro');
    const [challenge, setChallenge] = useState<ChallengeData | null>(null);
    const [challengeLoading, setChallengeLoading] = useState(false);
    const [frame1DataUrl, setFrame1DataUrl] = useState<string>('');
    const [frame2DataUrl, setFrame2DataUrl] = useState<string>('');
    const [qualityWarning, setQualityWarning] = useState<string | null>(null);
    const [rejectionReason, setRejectionReason] = useState<string | null>(null);
    const [reverificationRequired, setReverificationRequired] = useState(false);

    const [cameraStarting, setCameraStarting] = useState(false);
    const [cameraActive, setCameraActive] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const cameraSessionRef = useRef(0);
    const submittingRef = useRef(false);
    const toast = useToast();
    const { updateUser } = useAuth();

    const syncVerifiedStateGlobally = useCallback((isVerified: boolean) => {
        if (isVerified) {
            updateUser({
                is_verified: true,
                isVerified: true,
                isIdVerified: true
            });
            try {
                api.profile.invalidate();
            } catch {}
        }
        onVerifiedChange?.(isVerified);
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('verification:updated', {
                detail: { status: isVerified ? 'APPROVED' : 'PENDING', isVerified, isIdVerified: isVerified }
            }));
        }
    }, [updateUser, onVerifiedChange]);

    const checkStatus = useCallback(async () => {
        try {
            const res = await api.verification.getStatus();
            if (res.isVerified) {
                setStatus('APPROVED');
                setRejectionReason(null);
                setReverificationRequired(false);
            } else if (res.request?.status === 'PENDING') {
                setStatus('PENDING');
            } else if (res.request?.status === 'REJECTED') {
                setStatus('REJECTED');
                setRejectionReason(res.lastRejectionReason || null);
            } else {
                setStatus('IDLE');
                if (res.reverificationRequired) {
                    setReverificationRequired(true);
                    setRejectionReason(res.lastRejectionReason || 'Your profile photos changed. Complete a quick selfie check to restore your blue tick.');
                }
            }
        } catch (e) {
            console.error('Failed to check verification status', e);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        checkStatus();
    }, [checkStatus]);

    const stopCamera = useCallback(() => {
        cameraSessionRef.current += 1;
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => {
                try { t.stop(); } catch {}
            });
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setCameraActive(false);
        setCameraStarting(false);
    }, []);

    const startLiveCamera = useCallback(async () => {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            setCameraError('Live browser camera is unavailable on this device. Tap "Open Device Camera" below.');
            setCameraActive(false);
            return;
        }
        stopCamera();
        const sessionId = cameraSessionRef.current;
        setCameraStarting(true);
        setCameraError(null);
        setQualityWarning(null);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } },
                audio: false
            });
            if (cameraSessionRef.current !== sessionId) {
                stream.getTracks().forEach(t => t.stop());
                return;
            }
            streamRef.current = stream;
            setCameraActive(true);
            requestAnimationFrame(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    videoRef.current.play().catch(() => {});
                }
            });
        } catch (err: any) {
            const isDenied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
            setCameraError(
                isDenied
                    ? 'Camera permission was blocked. Allow camera access in your browser/app settings, or tap "Open Device Camera" below.'
                    : 'Could not start live camera. Tap "Open Device Camera" below to take a live selfie.'
            );
            setCameraActive(false);
        } finally {
            setCameraStarting(false);
        }
    }, [stopCamera]);

    useEffect(() => {
        if (cameraActive && videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(() => {});
        }
    }, [cameraActive]);

    useEffect(() => {
        if (modalOpen && (step === 'frame1' || step === 'frame2') && !cameraActive && !cameraStarting) {
            startLiveCamera();
        } else if (!modalOpen || step === 'review' || step === 'intro') {
            stopCamera();
        }
        return () => stopCamera();
        // Intentionally keyed on modalOpen/step to avoid restart loops
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [modalOpen, step]);

    const openVerificationModal = async () => {
        setStep('intro');
        setFrame1DataUrl('');
        setFrame2DataUrl('');
        setQualityWarning(null);
        setCameraError(null);
        setModalOpen(true);
        setChallengeLoading(true);
        try {
            const c = await api.verification.getChallenge();
            setChallenge(c);
        } catch (err: any) {
            const msg = String(err?.message || '');
            if (msg.toLowerCase().includes('already verified')) {
                setStatus('APPROVED');
                syncVerifiedStateGlobally(true);
                setModalOpen(false);
                return;
            }
            if (msg.toLowerCase().includes('pending')) {
                setStatus('PENDING');
                setModalOpen(false);
                return;
            }
            setChallenge(null);
        } finally {
            setChallengeLoading(false);
        }
    };

    const handleCloseModal = () => {
        if (submitting) return;
        stopCamera();
        setModalOpen(false);
    };

    const handleCaptureFrame = () => {
        const video = videoRef.current;
        if (!video || !video.videoWidth || !video.videoHeight) {
            toast.error('Camera is still initializing. Please wait a second.');
            return;
        }
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
        const width = Math.max(1, Math.round(video.videoWidth * scale));
        const height = Math.max(1, Math.round(video.videoHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Mirror horizontally to match natural front-camera preview
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, width, height);

        const qc = analyzeFrameQuality(canvas);
        if (!qc.ok) {
            setQualityWarning(qc.warning || 'Lighting looks poor. Please adjust and retake.');
            return;
        }
        setQualityWarning(null);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

        if (step === 'frame1') {
            setFrame1DataUrl(dataUrl);
            if (challenge?.poseId) {
                setStep('frame2');
            } else {
                stopCamera();
                setStep('review');
            }
        } else if (step === 'frame2') {
            setFrame2DataUrl(dataUrl);
            stopCamera();
            setStep('review');
        }
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            toast.error('Please capture a valid JPG, PNG, or WebP selfie photo.');
            return;
        }
        try {
            const { dataUrl, qualityWarning: qw } = await compressImageToDataUrl(file);
            if (qw) {
                setQualityWarning(qw);
            } else {
                setQualityWarning(null);
            }
            if (step === 'frame1' || !frame1DataUrl) {
                setFrame1DataUrl(dataUrl);
                if (challenge?.poseId) {
                    setStep('frame2');
                } else {
                    stopCamera();
                    setStep('review');
                }
            } else {
                setFrame2DataUrl(dataUrl);
                stopCamera();
                setStep('review');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Failed to process captured photo.');
        } finally {
            e.target.value = '';
        }
    };

    const handleSubmit = async () => {
        if (submittingRef.current) return;
        if (!frame1DataUrl) {
            toast.error('Please take your live selfie first.');
            return;
        }
        if (!consentAccepted) {
            toast.error('Please accept the one-time selfie privacy consent to proceed.');
            return;
        }
        submittingRef.current = true;
        setSubmitting(true);
        setSubmitStage('Checking selfie clarity...');

        const stageTimer1 = setTimeout(() => setSubmitStage('Confirming live pose...'), 1200);
        const stageTimer2 = setTimeout(() => setSubmitStage('Matching with your profile photos...'), 2600);

        try {
            const res = await api.verification.request(frame1DataUrl, {
                ...(frame2DataUrl ? { poseDocumentUrl: frame2DataUrl } : {}),
                ...(challenge?.challengeToken ? { challengeToken: challenge.challengeToken } : {})
            });
            const isInstantApproved = Boolean(res?.isVerified || res?.status === 'APPROVED');
            setStatus(isInstantApproved ? 'APPROVED' : 'PENDING');
            setRejectionReason(null);
            setReverificationRequired(false);
            stopCamera();
            setModalOpen(false);
            setFrame1DataUrl('');
            setFrame2DataUrl('');

            if (isInstantApproved) {
                syncVerifiedStateGlobally(true);
            } else {
                syncVerifiedStateGlobally(false);
            }

            toast.success(
                isInstantApproved
                    ? (res?.message || 'Selfie verified instantly! Your blue tick is now active everywhere.')
                    : (res?.message || 'Live selfie submitted! Our safety team will review it shortly.')
            );
        } catch (e: any) {
            toast.error(e?.message || 'Selfie verification failed. Please retry in better lighting.');
        } finally {
            clearTimeout(stageTimer1);
            clearTimeout(stageTimer2);
            submittingRef.current = false;
            setSubmitting(false);
            setSubmitStage('');
        }
    };

    if (loading) return null;
    if (status === 'APPROVED') return null;

    if (status === 'PENDING') {
        return (
            <Button
                variant="outline"
                size="sm"
                disabled
                className={`gap-1.5 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 ${className}`}
            >
                <Clock size={15} className="shrink-0" /> Selfie Review Pending
            </Button>
        );
    }

    const activePoseInstruction = step === 'frame2' && challenge?.instruction
        ? challenge.instruction
        : 'Look straight ahead with a neutral expression';

    const verificationModal = modalOpen && typeof document !== 'undefined' ? createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-600 flex items-center justify-center shrink-0">
                            <ShieldCheck size={22} />
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-900 dark:text-white text-base">Get Your Blue Tick</h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {challenge ? 'Quick 2-step live pose check (~10s)' : 'Private live selfie check'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleCloseModal}
                        disabled={submitting}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                        aria-label="Close verification modal"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Progress Indicator */}
                {step !== 'intro' && (
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                        <div className={`flex-1 h-1.5 rounded-full ${frame1DataUrl ? 'bg-emerald-500' : 'bg-blue-500'}`} />
                        {challenge?.poseId && (
                            <div className={`flex-1 h-1.5 rounded-full ${frame2DataUrl ? 'bg-emerald-500' : step === 'frame2' ? 'bg-blue-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
                        )}
                        <div className={`flex-1 h-1.5 rounded-full ${step === 'review' ? 'bg-blue-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
                    </div>
                )}

                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={handleFileChange}
                    className="hidden"
                />

                {/* Step 0: Pre-capture checklist & DPDP consent */}
                {step === 'intro' && (
                    <div className="space-y-3.5">
                        {rejectionReason && (
                            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
                                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-bold">{reverificationRequired ? 'Re-verification Needed' : 'Previous Attempt Note'}</p>
                                    <p className="mt-0.5">{rejectionReason}</p>
                                </div>
                            </div>
                        )}

                        {challenge?.hasRealProfilePhoto === false && (
                            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-bold">Upload a clear profile photo first</p>
                                    <p className="mt-0.5">We match your live selfie against your profile photos. Adding a clear solo photo first gives you instant approval!</p>
                                </div>
                            </div>
                        )}

                        <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 space-y-2 text-xs text-gray-700 dark:text-gray-200">
                            <p className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                                <SunMedium size={15} /> For instant approval:
                            </p>
                            <ul className="space-y-1.5 pl-1">
                                <li className="flex items-center gap-2"><CheckCircle2 size={13} className="text-emerald-500 shrink-0" /> Stand in bright, even front lighting</li>
                                <li className="flex items-center gap-2"><CheckCircle2 size={13} className="text-emerald-500 shrink-0" /> Remove sunglasses, masks, or caps</li>
                                <li className="flex items-center gap-2"><CheckCircle2 size={13} className="text-emerald-500 shrink-0" /> Take 2 quick live frames (neutral + random pose)</li>
                            </ul>
                        </div>

                        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 cursor-pointer text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                            <input
                                type="checkbox"
                                checked={consentAccepted}
                                onChange={(e) => setConsentAccepted(e.target.checked)}
                                className="mt-0.5 accent-blue-600"
                            />
                            <span>
                                <Lock size={11} className="inline mr-1 text-emerald-500" />
                                I consent to a one-time selfie check against my profile photos. Selfies are <strong>never shown publicly</strong> and are <strong>auto-deleted after verification</strong>.
                            </span>
                        </label>

                        <Button
                            type="button"
                            disabled={challengeLoading || !consentAccepted}
                            onClick={() => setStep('frame1')}
                            className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold gap-2 h-11 rounded-xl"
                        >
                            {challengeLoading ? <><Loader2 size={16} className="animate-spin" /> Preparing Challenge...</> : <><Camera size={18} /> Start Live Selfie Check</>}
                        </Button>
                    </div>
                )}

                {/* Step 1 & 2: Live Camera Capture */}
                {(step === 'frame1' || step === 'frame2') && (
                    <div className="space-y-3">
                        <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-center">
                            <p className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">
                                {step === 'frame1' ? 'Step 1 of 2 • Neutral Selfie' : `Step 2 of 2 • ${challenge?.shortLabel || 'Pose Check'}`}
                            </p>
                            <p className="text-xs font-bold text-gray-900 dark:text-white mt-0.5">
                                {activePoseInstruction}
                            </p>
                        </div>

                        {qualityWarning && (
                            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                                <SunMedium size={15} className="shrink-0" />
                                <span>{qualityWarning}</span>
                            </div>
                        )}

                        {cameraActive ? (
                            <div className="space-y-3">
                                <div className="relative aspect-square max-h-72 mx-auto rounded-2xl overflow-hidden bg-black border-2 border-blue-500/50 shadow-inner">
                                    <video
                                        ref={videoRef}
                                        autoPlay
                                        playsInline
                                        muted
                                        className="w-full h-full object-cover scale-x-[-1]"
                                    />
                                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                        <div className={`w-44 h-56 rounded-full border-2 border-dashed ${qualityWarning ? 'border-amber-400' : 'border-emerald-300/90'}`} />
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    onClick={handleCaptureFrame}
                                    className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold gap-2 h-11 rounded-xl"
                                >
                                    <Camera size={18} /> {step === 'frame1' ? 'Capture Neutral Selfie' : `Capture Pose: ${challenge?.shortLabel || 'Pose'}`}
                                </Button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={cameraStarting}
                                    className="w-full py-10 px-4 border-2 border-dashed border-blue-300 dark:border-blue-800 rounded-xl flex flex-col items-center justify-center gap-2 text-blue-600 dark:text-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 transition-colors cursor-pointer text-center"
                                >
                                    {cameraStarting ? (
                                        <>
                                            <Loader2 size={26} className="animate-spin" />
                                            <span className="text-sm font-bold">Starting Front Camera...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Camera size={28} />
                                            <span className="text-sm font-bold">Open Device Camera</span>
                                            <span className="text-[11px] text-gray-500 max-w-xs">
                                                {cameraError || 'Center your face clearly inside the frame in good lighting.'}
                                            </span>
                                        </>
                                    )}
                                </button>
                                {!cameraStarting && cameraError && (
                                    <button
                                        type="button"
                                        onClick={startLiveCamera}
                                        className="w-full text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                                    >
                                        Retry Browser Camera
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* Step 3: Side-by-side preview & submit */}
                {step === 'review' && (
                    <div className="space-y-3">
                        <div className={`grid gap-2.5 ${frame2DataUrl ? 'grid-cols-2' : 'grid-cols-1'}`}>
                            <div className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800">
                                <img src={frame1DataUrl} alt="Neutral selfie preview" className="w-full aspect-square object-cover" />
                                <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-bold">
                                    1. Neutral
                                </span>
                            </div>
                            {frame2DataUrl && (
                                <div className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800">
                                    <img src={frame2DataUrl} alt="Pose selfie preview" className="w-full aspect-square object-cover" />
                                    <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-blue-600/90 text-white text-[10px] font-bold">
                                        2. {challenge?.shortLabel || 'Pose'}
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                    setFrame1DataUrl('');
                                    setFrame2DataUrl('');
                                    setStep('frame1');
                                }}
                                className="text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-blue-600 flex items-center gap-1"
                            >
                                <RefreshCw size={13} /> Retake Both
                            </button>
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                                <Lock size={11} /> Deleted after check
                            </span>
                        </div>

                        {submitting && (
                            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 flex items-center gap-2.5 text-xs font-semibold text-blue-700 dark:text-blue-200">
                                <Loader2 size={16} className="animate-spin shrink-0" />
                                <span>{submitStage || 'Verifying your live selfie...'}</span>
                            </div>
                        )}

                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={handleCloseModal} disabled={submitting}>
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                onClick={handleSubmit}
                                disabled={!frame1DataUrl || submitting || !consentAccepted}
                                className="bg-blue-600 hover:bg-blue-700 text-white gap-2 font-bold"
                            >
                                {submitting ? <><Loader2 size={15} className="animate-spin" /> Checking...</> : 'Verify & Get Blue Tick'}
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </div>,
        document.body
    ) : null;

    return (
        <>
            {status === 'REJECTED' || reverificationRequired ? (
                <Button
                    onClick={openVerificationModal}
                    variant="outline"
                    size="sm"
                    className={`gap-1.5 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-800/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 ${className}`}
                >
                    <AlertCircle size={15} className="shrink-0" /> {reverificationRequired ? 'Re-Verify Selfie' : 'Retry Selfie Check'}
                </Button>
            ) : (
                <Button
                    onClick={openVerificationModal}
                    variant="outline"
                    size="sm"
                    className={`gap-1.5 border-blue-200 dark:border-blue-800/60 text-blue-600 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 ${className}`}
                >
                    <BadgeCheck size={15} className="shrink-0" /> Get Selfie Verified
                </Button>
            )}
            {verificationModal}
        </>
    );
}
