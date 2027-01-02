'use client';

import { useState, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, getApiUrl } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';
import { RELIGION_OPTIONS, ZODIAC_OPTIONS } from '@/lib/religionUtils';
import Cropper from 'react-easy-crop';
import { Edit2, Trash2, Camera, X, RotateCw, Sparkles, Wand2, Lock } from 'lucide-react';
import { compressProfilePhotos, MAX_PROFILE_PHOTOS } from '@/lib/imageUpload';
import { detectGpsOrIpLocation } from '@/lib/locationAutofill';
import GuruProfileInterviewModal from './GuruProfileInterviewModal';

interface ProfileEditorProps {
    initialData: any;
    onSave: (newData: any) => void;
    onCancel: () => void;
}

const PHOTO_FILTERS = [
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

function rotateSize(width: number, height: number, rotation: number) {
    const rotRad = (rotation * Math.PI) / 180;
    return {
        width: Math.abs(Math.cos(rotRad) * width) + Math.abs(Math.sin(rotRad) * height),
        height: Math.abs(Math.sin(rotRad) * width) + Math.abs(Math.cos(rotRad) * height),
    };
}

async function loadCorsSafeImage(imageSrc: string): Promise<HTMLImageElement> {
    const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = (err) => reject(err);
            img.src = src;
        });

    try {
        return await load(imageSrc);
    } catch (firstErr) {
        // Fallback via backend /photo/r2/* proxy (sets Access-Control-Allow-Origin: *)
        // when the public r2.dev domain does not return CORS headers for canvas editing.
        if (typeof imageSrc === 'string' && imageSrc.includes('.r2.dev/')) {
            const keyMatch = imageSrc.match(/\.r2\.dev\/((?:profiles|stories|reels|instants|avatars|public)\/[^?#]+)$/);
            if (keyMatch && keyMatch[1]) {
                const proxySrc = `${getApiUrl()}/photo/r2/${keyMatch[1]}`;
                return await load(proxySrc);
            }
        }
        throw firstErr;
    }
}

async function getCroppedImg(
    imageSrc: string,
    pixelCrop: { x: number; y: number; width: number; height: number },
    rotation = 0,
    filter = 'none'
): Promise<string> {
    const image = await loadCorsSafeImage(imageSrc);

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

export default function ProfileEditor({ initialData, onSave, onCancel }: ProfileEditorProps) {
    const toast = useToast();
    const [formData, setFormData] = useState(() => {
        const data = { ...(initialData || {}) };
        // Self-heal: If user has a main photo but empty photos array, seed the array so it's not lost on new uploads
        if (!data.photos || data.photos.length === 0) {
            data.photos = data.photoUrl ? [data.photoUrl] : [];
        }
        
        // Initialize a raw string for editing interests so commas don't get filtered out while typing
        if (Array.isArray(data.interests)) {
            data.interests_raw = data.interests.join(', ');
        } else if (typeof data.interests === 'string') {
            data.interests_raw = data.interests;
        }

        return data;
    });

    // Image Editor States
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [editingPhoto, setEditingPhoto] = useState<string | null>(null);
    const [editingPhotoIdx, setEditingPhotoIdx] = useState<number | null>(null);
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
    const [activeFilter, setActiveFilter] = useState<string>('none');
    const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
    const [originalPhotos, setOriginalPhotos] = useState<Record<string, string>>({});

    const handlePhotoFiles = async (files: FileList | File[]) => {
        if (!files || files.length === 0) return;
        const fileArr = Array.from(files);

        const currentPhotos = formData.photos || [];
        const isImportedGoogle = (p: string) => typeof p === 'string' && p.includes('googleusercontent.com');
        const isDicebear = (p: string) => typeof p === 'string' && p.includes('dicebear.com');

        const basePhotos = (currentPhotos.length === 1 && (isImportedGoogle(currentPhotos[0]) || isDicebear(currentPhotos[0])))
            ? []
            : currentPhotos.filter((p: string) => !isDicebear(p));

        if (basePhotos.length >= MAX_PROFILE_PHOTOS) {
            toast.error(`Maximum ${MAX_PROFILE_PHOTOS} photos allowed. Remove one to add more.`);
            return;
        }

        const slotsLeft = MAX_PROFILE_PHOTOS - basePhotos.length;
        const toProcess = fileArr.slice(0, slotsLeft);
        if (fileArr.length > slotsLeft) {
            toast.info(`Selecting first ${slotsLeft} photo${slotsLeft > 1 ? 's' : ''} (${MAX_PROFILE_PHOTOS} photos max limit).`);
        }

        setIsProcessingPhoto(true);
        try {
            const newPhotos = await compressProfilePhotos(toProcess, {
                maxDim: 1080,
                quality: 0.78,
                concurrency: 2,
                onError: (_name, msg) => toast.error(msg),
            });

            if (newPhotos.length > 0) {
                const cleanExisting = basePhotos.filter((p: string) => !isImportedGoogle(p));
                // Keep existing primary photo at index 0 so adding secondary photos never overwrites it
                // or triggers strict primary-face rejection on non-portrait gallery pictures.
                const updatedPhotos = [...cleanExisting, ...newPhotos].slice(0, MAX_PROFILE_PHOTOS);
                setFormData((prev: any) => ({
                    ...prev,
                    photos: updatedPhotos,
                    photoUrl: updatedPhotos[0]
                }));
                toast.success(`${newPhotos.length} photo${newPhotos.length > 1 ? 's' : ''} added! Tap Save Changes below to save.`);
            }
        } finally {
            setIsProcessingPhoto(false);
        }
    };

    const [loading, setLoading] = useState(false);
    const [roasting, setRoasting] = useState(false);
    const [showGuruInterview, setShowGuruInterview] = useState(false);
    const [roastResult, setRoastResult] = useState<{roast: string, score: number, tips: string[]} | null>(null);

    // AI Bio Generator States
    const [showAiBioModal, setShowAiBioModal] = useState(false);
    const [aiVibe, setAiVibe] = useState('Warm & Friendly');
    const [aiHobby, setAiHobby] = useState('Travel & Exploring');
    const [aiLookingFor, setAiLookingFor] = useState('Genuine & Caring Companion');
    const [isGeneratingBio, setIsGeneratingBio] = useState(false);

    const handleGenerateAiBio = () => {
        setIsGeneratingBio(true);
        setTimeout(() => {
            const profession = formData.career?.profession || 'professional';

            const vibeDescriptions: Record<string, string> = {
                'Warm & Friendly': `I'm a warm, down-to-earth person who values deep connections, family, and meaningful conversations.`,
                'Ambitious & Driven': `I'm a passionate and goal-oriented ${profession} who balances career ambition with a meaningful personal life.`,
                'Creative & Adventurous': `I have a creative soul, a curious mind, and a love for discovering new perspectives and experiences.`,
                'Family & Values-Focused': `Rooted in traditions with a modern outlook, family, mutual respect, and warmth mean everything to me.`
            };

            const hobbyDescriptions: Record<string, string> = {
                'Travel & Exploring': `In my free time, I love traveling to new places, exploring local cultures, and trying new food spots.`,
                'Coffee & Good Books': `I enjoy quiet coffee moments, thoughtful discussions, reading good books, and weekend getaways.`,
                'Music & Fitness': `Music, fitness, and living a healthy, active lifestyle keep me energized and positive every day.`,
                'Cooking & Foodie': `I enjoy cooking delicious meals, hosting friends, and discovering cozy restaurants.`
            };

            const goalDescriptions: Record<string, string> = {
                'Genuine & Caring Companion': `Looking for a genuine, kind-hearted life partner to share life's simple joys and build a loving future together.`,
                'Ambitious Partner with Shared Values': `Hoping to connect with an understanding, goal-minded companion who shares similar life values.`,
                'Adventure Buddy for Life': `Seeking a fun-loving best friend and life partner for lifelong adventures and mutual growth.`,
                'Serious Marriage & Family': `Looking for a compatible partner for a serious marriage and a beautiful family journey together.`
            };

            const generatedBio = `${vibeDescriptions[aiVibe] || vibeDescriptions['Warm & Friendly']} ${hobbyDescriptions[aiHobby] || hobbyDescriptions['Travel & Exploring']} ${goalDescriptions[aiLookingFor] || goalDescriptions['Genuine & Caring Companion']}`;

            handleChange('root', 'aboutMe', generatedBio);
            setIsGeneratingBio(false);
            setShowAiBioModal(false);
            toast.success("✨ AI Profile Bio generated!");
        }, 300);
    };

    const handleRoast = async () => {
        setRoasting(true);
        try {
            const res = await api.ai.profileRoast();
            if (res.error) {
                toast.error(res.error);
            } else {
                setRoastResult(res);
            }
        } catch (e: any) {
            toast.error(e.message || "Failed to summon the Love Guru.");
        } finally {
            setRoasting(false);
        }
    };

    const handleChange = (section: string, field: string, value: any) => {
        setFormData((prev: any) => {
            if (section === 'root') {
                return { ...prev, [field]: value };
            } else {
                return {
                    ...prev,
                    [section]: {
                        ...(prev[section] || {}),
                        [field]: value
                    }
                };
            }
        });
    };

    const handleSave = async () => {
        // Enforce Location Fields: require City; require State for India, auto-fallback for international
        const city = formData.location?.city?.trim();
        const country = formData.location?.country?.trim() || 'India';
        const isIndia = country.toLowerCase() === 'india';
        const state = formData.location?.state?.trim() || (!isIndia ? (country || city) : '');
        const district = formData.location?.district?.trim() || city;

        if (!city || (isIndia && !state)) {
            toast.error(isIndia ? "Please ensure City and State are filled." : "Please enter your City.");
            return;
        }

        setLoading(true);
        try {
            // Build clean payload — strip base64 from photoUrl to avoid bypassing backend upload
            const payload = {
                ...formData,
                location: {
                    ...(formData.location || {}),
                    city,
                    district,
                    state,
                    country
                }
            };

            // If the primary photoUrl is base64, don't send it separately — the backend will
            // derive it from the photos[] array after uploading to Supabase
            if (payload.photoUrl && typeof payload.photoUrl === 'string' && payload.photoUrl.startsWith('data:')) {
                delete payload.photoUrl;
            }

            // Convert raw comma separated interests back into an array before saving
            if (payload.interests_raw !== undefined) {
                payload.interests = payload.interests_raw.split(',').map((s: string) => s.trim()).filter(Boolean);
            }

            const res = await api.profile.updateProfile(payload);
            if (res.success) {
                if (Array.isArray(res.rejectedPhotos) && res.rejectedPhotos.length > 0) {
                    toast.error(res.message || `${res.rejectedPhotos.length} photo(s) were skipped during upload.`);
                }
                try { localStorage.removeItem('matches_cache_v2'); } catch (_) {}
                onSave(res.profile || formData);
            }
        } catch (err: any) {
            toast.error(err.message || "Failed to save profile.");
        } finally {
            setLoading(false);
        }
    };

    const claimingRewardRef = useRef(false);
    const handleClaimReward = async () => {
        if (claimingRewardRef.current) return;
        claimingRewardRef.current = true;
        setLoading(true);
        try {
            const res = await api.post('/profile/claim-completion');
            
            if (res.success) {
                toast.success(res.message);
                setFormData((prev: any) => ({
                    ...prev,
                    is_profile_completed_reward_claimed: true,
                    ...(typeof res.coins === 'number' ? { coins: res.coins } : {})
                }));
            } else {
                toast.error(res.error || "Failed to claim reward");
            }
        } catch (e: any) {
            toast.error(e?.message || "Network error claiming reward.");
        } finally {
            claimingRewardRef.current = false;
            setLoading(false);
        }
    };

    const countFields = [
        formData.photos?.length > 0,
        formData.aboutMe,
        formData.name,
        formData.gender,
        formData.maritalStatus,
        formData.motherTongue,
        formData.dob,
        formData.location?.city,
        formData.career?.profession,
        formData.expectations || formData.prompt
    ];
    const completionPercentage = Math.round((countFields.filter(Boolean).length / countFields.length) * 100);

    return (
        <div className="fixed inset-0 w-full h-[100dvh] md:relative md:max-h-[85vh] flex flex-col bg-white dark:bg-gray-800 md:rounded-2xl shadow-xl border-x-0 border-y md:border border-gray-100 dark:border-gray-800 overflow-hidden z-[2000] md:z-auto animate-in slide-in-from-bottom md:slide-in-from-bottom-0 duration-300">
            <div className="bg-indigo-600 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] md:px-6 md:py-4 flex justify-between items-center text-white flex-shrink-0">
                <h3 className="text-base md:text-lg font-bold">Edit Profile</h3>
                <button onClick={onCancel} className="bg-white/20 hover:bg-white/30 p-2 rounded-full text-white transition-colors">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>

            <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 bg-white dark:bg-gray-800">
                {/* GAMIFICATION WIDGET & AI ROAST */}
            <div className="bg-indigo-50 dark:bg-indigo-900/30 border-b border-indigo-100 dark:border-indigo-800/50 p-3 md:p-6 flex flex-col md:flex-row items-center justify-between gap-3 md:gap-4">
                <div className="w-full flex-1">
                    <div className="flex justify-between items-center mb-1.5">
                        <h4 className="font-bold tracking-wide text-indigo-900 dark:text-indigo-100 text-xs sm:text-sm">Profile Completeness</h4>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 text-xs sm:text-sm">{completionPercentage}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-indigo-200 dark:bg-indigo-950 rounded-full overflow-hidden">
                        <div 
                            className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-500" 
                            style={{ width: `${completionPercentage}%` }} 
                        />
                    </div>
                    <p className="hidden sm:block text-xs text-indigo-700 dark:text-indigo-300 mt-2">
                        {completionPercentage === 100 ? "Your profile is fully complete!" : "Add more details to boost your matching rate completely!"}
                    </p>
                </div>
                
                <div className="flex flex-row gap-2 w-full md:w-auto flex-wrap">
                    <Button
                        type="button"
                        onClick={() => setShowGuruInterview(true)}
                        className="flex-1 sm:flex-none bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold shadow-lg shadow-indigo-500/20 whitespace-nowrap text-xs h-9 sm:h-10 px-3 sm:px-4"
                    >
                        🧘 Guru Interview
                    </Button>
                    {/* The Roast Button */}
                    <Button 
                        onClick={handleRoast} 
                        disabled={roasting}
                        className="flex-1 sm:flex-none bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white font-bold shadow-lg shadow-rose-500/20 whitespace-nowrap text-xs h-9 sm:h-10 px-3 sm:px-4"
                    >
                        {roasting ? "🔮 Thinking..." : "🔥 Roast Profile"}
                    </Button>

                    {completionPercentage === 100 && !formData.is_profile_completed_reward_claimed ? (
                        <Button 
                            onClick={handleClaimReward} 
                            disabled={loading}
                            className="flex-1 sm:flex-none bg-gradient-to-r from-amber-400 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-white font-bold shadow-lg shadow-amber-500/20 whitespace-nowrap animate-pulse text-xs h-9 sm:h-10 px-3 sm:px-4"
                        >
                            💰 Claim Coins
                        </Button>
                    ) : completionPercentage < 100 ? (
                        <div className="flex-1 sm:flex-none bg-white dark:bg-gray-800 px-3 rounded-lg border border-indigo-200 dark:border-indigo-700 text-[10px] sm:text-xs font-bold text-indigo-800 dark:text-indigo-300 whitespace-nowrap text-center opacity-80 cursor-not-allowed flex items-center justify-center h-9 sm:h-10">
                            🔒 50 Coins at 100%
                        </div>
                    ) : null}
                </div>
            </div>

            {/* ROAST RESULT DISPLAY */}
            {roastResult && (
                <div className="bg-gradient-to-br from-rose-50 to-pink-50/80 dark:from-rose-950/40 dark:to-pink-950/20 border-b border-rose-100 dark:border-rose-900/40 p-4 sm:p-6 animate-in fade-in slide-in-from-top-4 duration-500 relative group">
                    <div className="flex items-start gap-3 sm:gap-4">
                        <div className="text-3xl sm:text-4xl animate-bounce">🔥</div>
                        <div className="flex-1 space-y-4">
                            <div>
                                <h3 className="text-base sm:text-lg font-extrabold text-rose-900 dark:text-rose-100 flex items-center gap-2">
                                    Guru's Verdict
                                </h3>
                                
                                <div className="mt-2 flex items-center gap-3">
                                    <div className="h-2 w-32 bg-rose-200 dark:bg-rose-900 rounded-full overflow-hidden">
                                        <div 
                                            className="h-full bg-gradient-to-r from-rose-500 to-amber-500 rounded-full" 
                                            style={{ width: `${roastResult.score * 10}%` }}
                                        />
                                    </div>
                                    <span className="text-xs sm:text-sm font-bold text-rose-700 dark:text-rose-300">{roastResult.score}/10 rating</span>
                                </div>

                                <p className="text-rose-800 dark:text-rose-200 mt-3 text-xs sm:text-sm italic font-semibold leading-relaxed bg-white/40 dark:bg-black/10 p-3 rounded-lg border border-rose-100/50 dark:border-rose-900/20">
                                    "{roastResult.roast}"
                                </p>
                            </div>
                            
                            <div className="bg-white/70 dark:bg-black/20 rounded-xl p-4 border border-rose-200/50 dark:border-rose-800/50 shadow-sm">
                                <h4 className="font-bold text-rose-900 dark:text-rose-100 mb-2.5 text-xs uppercase tracking-wider flex items-center gap-1.5">
                                    <span>✨</span> How to Polish Your Profile:
                                </h4>
                                <ul className="space-y-2">
                                    {(Array.isArray(roastResult?.tips) ? roastResult.tips : []).map((tip, i) => (
                                        <li key={i} className="flex gap-2 text-xs sm:text-sm text-rose-800/90 dark:text-rose-200/90 items-start">
                                            <span className="text-rose-500 font-bold mt-0.5">✅</span> 
                                            <span>{tip}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                        <button onClick={() => setRoastResult(null)} className="text-rose-400 hover:text-rose-600 transition-colors p-1 bg-rose-100/50 dark:bg-rose-900/30 rounded-full text-xs font-bold w-6 h-6 flex items-center justify-center hover:scale-105 active:scale-95"><X size={12} /></button>
                    </div>
                </div>
            )}

            <div className="p-4 sm:p-6 space-y-6 sm:space-y-8">
                {/* Photo Upload Section */}
                {/* Photo Gallery Upload Section */}
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wide">Profile Photos</h4>
                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-0.5 rounded-full">
                            {formData.photos?.length || (formData.photoUrl ? 1 : 0)}/{MAX_PROFILE_PHOTOS}
                        </span>
                    </div>

                    <label 
                        htmlFor="profile-photos-input"
                        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                        onDrop={async (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const files = e.dataTransfer?.files;
                            if (files && files.length > 0) {
                                await handlePhotoFiles(files);
                            }
                        }}
                        className="border-2 border-dashed border-indigo-200 dark:border-indigo-800 rounded-xl bg-indigo-50/50 dark:bg-indigo-900/20 p-6 flex flex-col items-center justify-center text-center hover:bg-indigo-50/80 dark:hover:bg-indigo-900/30 transition-all cursor-pointer relative group block"
                    >
                        <input
                            id="profile-photos-input"
                            ref={fileInputRef}
                            type="file"
                            multiple
                            accept="image/*"
                            className="sr-only"
                            onChange={async (e) => {
                                const files = e.target.files;
                                if (files && files.length > 0) {
                                    await handlePhotoFiles(files);
                                }
                                e.target.value = '';
                            }}
                        />
                        <div className="w-16 h-16 bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-full flex items-center justify-center mb-3 group-hover:scale-110 transition-transform pointer-events-none">
                            {isProcessingPhoto ? <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-indigo-600"></div> : <Camera size={28} />}
                        </div>
                        <h5 className="font-semibold text-gray-900 dark:text-gray-100 text-base pointer-events-none">
                            {isProcessingPhoto ? "Processing Photos..." : "Upload Profile Photos"}
                        </h5>
                        <p className="text-xs text-gray-500 mt-1 max-w-sm pointer-events-none">Tap anywhere here to choose from Gallery or Camera (Up to 10 photos, max 20MB)</p>
                        <span
                            className="mt-3.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-indigo-500/20 transition-all flex items-center gap-2 pointer-events-none"
                        >
                            <Camera size={16} />
                            <span>Browse & Upload Photos</span>
                        </span>
                    </label>

                    {/* Preview Gallery */}
                    {(formData.photos?.length > 0 || formData.photoUrl) && (
                        <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-gray-300">
                            {(formData.photos?.length > 0 ? formData.photos : [formData.photoUrl]).map((photo: string, idx: number) => {
                                if (!photo) return null;
                                return (
                                <div key={idx} className="relative w-28 h-28 flex-shrink-0 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 shadow-md group">
                                    <img src={photo} alt="Upload" className="w-full h-full object-cover" />
                                    
                                    {/* Edit Button */}
                                    <button
                                        onClick={(e) => {
                                            e.preventDefault();
                                            const original = originalPhotos[photo] || photo;
                                            setEditingPhoto(original);
                                            setEditingPhotoIdx(idx);
                                            setCrop({ x: 0, y: 0 });
                                            setZoom(1);
                                            setRotation(0);
                                            setActiveFilter('none');
                                            setCroppedAreaPixels(null);
                                        }}
                                        className="absolute top-1.5 left-1.5 bg-black/60 hover:bg-indigo-600 border border-white/20 text-white w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 hover:scale-110 active:scale-90 z-20 backdrop-blur-sm"
                                        title="Edit Photo"
                                    >
                                        <Edit2 size={14} className="stroke-[2.5]" />
                                    </button>

                                    <button
                                        onClick={() => {
                                            const currentArr = formData.photos?.length > 0 ? formData.photos : [formData.photoUrl];
                                            if (currentArr.length <= 1) {
                                                toast.error("You must have at least one photo!");
                                                return;
                                            }
                                            const newPhotos = currentArr.filter((_: any, i: number) => i !== idx);
                                            setFormData((prev: any) => ({
                                                ...prev,
                                                photos: newPhotos,
                                                photoUrl: idx === 0 ? (newPhotos[0] || '') : prev.photoUrl // Update primary if first deleted
                                            }));
                                        }}
                                        className="absolute top-1.5 right-1.5 bg-black/60 hover:bg-red-600 border border-white/20 text-white w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 hover:scale-110 active:scale-90 z-20 backdrop-blur-sm"
                                        title="Delete Photo"
                                    >
                                        <Trash2 size={14} className="stroke-[2.5]" />
                                    </button>
                                    {/* Star for Primary - Fallback to idx === 0 if photoUrl logic is desynced */}
                                    {(formData.photoUrl === photo || idx === 0) && (
                                        <div className="absolute bottom-1.5 left-1.5 bg-amber-500 text-white text-[9px] px-2 py-0.5 rounded-md shadow-md font-extrabold uppercase tracking-wider">
                                            Main
                                        </div>
                                    )}
                                </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Women & User Safety: Photo Privacy Control */}
                    <div className="p-4 rounded-2xl bg-gradient-to-r from-pink-500/10 via-purple-500/10 to-indigo-500/10 border border-pink-200 dark:border-pink-800/60 mt-3">
                        <div className="flex items-center justify-between">
                            <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                    <span className="text-base">🛡️</span>
                                    <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white">Photo Privacy Shield</span>
                                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-pink-100 dark:bg-pink-900/50 text-pink-700 dark:text-pink-300">Safety First</span>
                                </div>
                                <p className="text-[11px] text-gray-600 dark:text-gray-400">
                                    Keep your photos blurred until you accept a connection request from a member.
                                </p>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer ml-3 shrink-0">
                                <input
                                    type="checkbox"
                                    className="sr-only peer"
                                    checked={formData.photo_privacy === 'blurred_until_accept'}
                                    onChange={(e) => handleChange('root', 'photo_privacy', e.target.checked ? 'blurred_until_accept' : 'public')}
                                />
                                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-pink-600"></div>
                            </label>
                        </div>
                    </div>
                </div>

                {/* About Me */}
                <div>
                    <div className="flex items-center justify-between border-b pb-2 mb-4">
                        <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wide">About Me</h4>
                        <button
                            type="button"
                            onClick={() => setShowAiBioModal(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white text-xs font-bold shadow-md hover:scale-105 transition-all cursor-pointer"
                        >
                            <Sparkles size={13} />
                            <span>✨ Write AI Bio</span>
                        </button>
                    </div>
                    <textarea
                        className="w-full p-3 border border-gray-200 dark:border-gray-700 rounded-md text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-800 focus:ring-1 focus:ring-indigo-500 placeholder:text-gray-400 dark:placeholder:text-gray-500"
                        rows={4}
                        placeholder="Describe your personality, hobbies, and what you are looking for..."
                        value={formData.aboutMe || ''}
                        onChange={e => handleChange('root', 'aboutMe', e.target.value)}
                    />
                </div>

                {/* AI Bio Generator Modal */}
                {showAiBioModal && (
                    <div className="fixed inset-0 z-[100000] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200 select-none">
                        <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-3xl p-6 border border-purple-500/30 shadow-2xl space-y-5 relative">
                            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-600 flex items-center justify-center text-white font-bold shadow-md">
                                        ✨
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-gray-900 dark:text-white text-base">AI Profile Bio Generator</h3>
                                        <p className="text-[11px] text-gray-500 dark:text-gray-400">Select 3 choices to write your bio</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowAiBioModal(false)}
                                    className="p-1.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-all cursor-pointer"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="space-y-4 text-left">
                                {/* Choice 1: Personality Vibe */}
                                <div>
                                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1.5">1. Your Personality Vibe</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {['Warm & Friendly', 'Ambitious & Driven', 'Creative & Adventurous', 'Family & Values-Focused'].map(vibe => (
                                            <button
                                                key={vibe}
                                                type="button"
                                                onClick={() => setAiVibe(vibe)}
                                                className={`p-2.5 rounded-xl text-xs font-semibold border transition-all text-left cursor-pointer ${aiVibe === vibe ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-700 dark:text-indigo-300 shadow-sm' : 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                                            >
                                                {vibe}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Choice 2: Hobbies & Passions */}
                                <div>
                                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1.5">2. Your Favorite Hobbies</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {['Travel & Exploring', 'Coffee & Good Books', 'Music & Fitness', 'Cooking & Foodie'].map(hobby => (
                                            <button
                                                key={hobby}
                                                type="button"
                                                onClick={() => setAiHobby(hobby)}
                                                className={`p-2.5 rounded-xl text-xs font-semibold border transition-all text-left cursor-pointer ${aiHobby === hobby ? 'bg-purple-50 dark:bg-purple-950/60 border-purple-500 text-purple-700 dark:text-purple-300 shadow-sm' : 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                                            >
                                                {hobby}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Choice 3: Looking for */}
                                <div>
                                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1.5">3. What You're Looking For</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {['Genuine & Caring Companion', 'Ambitious Partner with Shared Values', 'Adventure Buddy for Life', 'Serious Marriage & Family'].map(goal => (
                                            <button
                                                key={goal}
                                                type="button"
                                                onClick={() => setAiLookingFor(goal)}
                                                className={`p-2.5 rounded-xl text-xs font-semibold border transition-all text-left cursor-pointer ${aiLookingFor === goal ? 'bg-pink-50 dark:bg-pink-950/60 border-pink-500 text-pink-700 dark:text-pink-300 shadow-sm' : 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                                            >
                                                {goal}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="pt-2 flex gap-3">
                                <Button type="button" variant="outline" className="flex-1 rounded-xl cursor-pointer" onClick={() => setShowAiBioModal(false)}>
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    onClick={handleGenerateAiBio}
                                    disabled={isGeneratingBio}
                                    className="flex-[2] rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold shadow-lg shadow-indigo-500/20 cursor-pointer"
                                >
                                    {isGeneratingBio ? '✨ Writing Bio...' : '✨ Insert AI Bio'}
                                </Button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Section 1: Basic Info */}
                <div>
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Basic Information</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Input label="Full Name" value={formData.name || ''} onChange={e => handleChange('root', 'name', e.target.value)} />
                        {/* Gender Field (Permanently Locked for Safety & Genuine Matchmaking) */}
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center justify-between">
                                <span className="flex items-center gap-1">
                                    Gender <span className="text-rose-500">*</span>
                                </span>
                                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800/60 flex items-center gap-1">
                                    <Lock size={10} /> Locked Identity
                                </span>
                            </label>
                            {formData.gender ? (
                                <div className="w-full h-10 px-3.5 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50/90 dark:bg-gray-900/60 text-gray-800 dark:text-gray-200 text-sm flex items-center justify-between select-none shadow-inner">
                                    <div className="flex items-center gap-2">
                                        {String(formData.gender).trim().toLowerCase() === 'female' ? (
                                            <>
                                                <span className="w-2 h-2 rounded-full bg-pink-500"></span>
                                                <span className="font-bold text-pink-600 dark:text-pink-400">♀ Female</span>
                                                <span className="text-[11px] font-semibold text-pink-600/70 dark:text-pink-400/70">(Queen VIP)</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                                                <span className="font-bold text-blue-600 dark:text-blue-400">♂ Male</span>
                                                <span className="text-[11px] font-semibold text-blue-600/70 dark:text-blue-400/70">(Standard Member)</span>
                                            </>
                                        )}
                                    </div>
                                    <span className="text-[11px] text-gray-400 dark:text-gray-500 flex items-center gap-1">
                                        <Lock size={12} /> Fixed
                                    </span>
                                </div>
                            ) : (
                                <select
                                    className="w-full h-10 px-3 py-2 rounded-md border border-amber-300 dark:border-amber-600 bg-amber-50/30 dark:bg-amber-950/20 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                    value={formData.gender || ''}
                                    onChange={e => handleChange('root', 'gender', e.target.value)}
                                >
                                    <option value="">Select Gender (Permanently locked once saved)</option>
                                    <option value="Male">♂ Male</option>
                                    <option value="Female">♀ Female</option>
                                </select>
                            )}
                            <p className="text-[11px] text-gray-400 dark:text-gray-500">
                                Gender is permanently locked to ensure authentic cross-gender matchmaking and safety.
                            </p>
                        </div>
                        {/* Marital Status Selector */}
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Marital Status</label>
                            <select
                                className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                value={formData.maritalStatus || ''}
                                onChange={e => handleChange('root', 'maritalStatus', e.target.value)}
                            >
                                <option value="">Select Status</option>
                                <option value="Single">Single</option>
                                <option value="Divorced">Divorced</option>
                                <option value="Widowed">Widowed</option>
                                <option value="Awaiting Divorce">Awaiting Divorce</option>
                            </select>
                        </div>
                        {/* Profile Managed By (Trust Signal) */}
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Profile Managed By</label>
                            <select
                                className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                value={formData.managed_by || formData.managedBy || 'Self'}
                                onChange={e => handleChange('root', 'managed_by', e.target.value)}
                            >
                                <option value="Self">Self (Candidate)</option>
                                <option value="Parent">Parent (Father / Mother)</option>
                                <option value="Sibling">Sibling (Brother / Sister)</option>
                                <option value="Relative">Relative</option>
                                <option value="Friend">Friend</option>
                            </select>
                        </div>
                        {/* Mother Tongue */}
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Mother Tongue / Language</label>
                            <select className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500" value={formData.motherTongue || ''} onChange={e => handleChange('root', 'motherTongue', e.target.value)}>
                                <option value="">Select Language</option>
                                <optgroup label="Global & International">
                                    <option>English</option>
                                    <option>Spanish</option>
                                    <option>French</option>
                                    <option>German</option>
                                    <option>Arabic</option>
                                    <option>Portuguese</option>
                                    <option>Italian</option>
                                    <option>Russian</option>
                                    <option>Japanese</option>
                                    <option>Mandarin Chinese</option>
                                    <option>Irish</option>
                                    <option>Dutch</option>
                                    <option>Korean</option>
                                    <option>Turkish</option>
                                    <option>Polish</option>
                                    <option>Tagalog</option>
                                    <option>Vietnamese</option>
                                    <option>Indonesian</option>
                                    <option>Persian</option>
                                </optgroup>
                                <optgroup label="Indian & South Asian">
                                    <option>Hindi</option>
                                    <option>Telugu</option>
                                    <option>Tamil</option>
                                    <option>Marathi</option>
                                    <option>Bengali</option>
                                    <option>Kannada</option>
                                    <option>Gujarati</option>
                                    <option>Punjabi</option>
                                    <option>Malayalam</option>
                                    <option>Odia</option>
                                    <option>Urdu</option>
                                    <option>Assamese</option>
                                    <option>Bhojpuri</option>
                                    <option>Bodo</option>
                                    <option>Dogri</option>
                                    <option>Haryanvi</option>
                                    <option>Kashmiri</option>
                                    <option>Konkani</option>
                                    <option>Maithili</option>
                                    <option>Manipuri (Meitei)</option>
                                    <option>Nepali</option>
                                    <option>Rajasthani</option>
                                    <option>Sindhi</option>
                                    <option>Tulu</option>
                                    <option>Other</option>
                                </optgroup>
                            </select>
                        </div>
                        {/* Date of Birth (Calculates Age) */}
                        <Input
                            label="Date of Birth"
                            type="date"
                            value={formData.dob ? new Date(formData.dob).toISOString().split('T')[0] : ''}
                            onChange={e => {
                                const dob = e.target.value;
                                // Calculate Age
                                if (dob) {
                                    const birthDate = new Date(dob);
                                    const today = new Date();
                                    let age = today.getFullYear() - birthDate.getFullYear();
                                    const m = today.getMonth() - birthDate.getMonth();
                                    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
                                        age--;
                                    }
                                    handleChange('root', 'age', age);
                                    handleChange('root', 'dob', dob);
                                }
                            }}
                        />
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Height</label>
                            <select
                                className="flex h-10 w-full rounded-md border border-gray-200 dark:border-gray-700 bg-transparent dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                value={formData.height || ''}
                                onChange={e => handleChange('root', 'height', e.target.value)}
                            >
                                <option value="">Select Height</option>
                                {["4'6\"","4'7\"","4'8\"","4'9\"","4'10\"","4'11\"",
                                  "5'0\"","5'1\"","5'2\"","5'3\"","5'4\"","5'5\"","5'6\"","5'7\"","5'8\"","5'9\"","5'10\"","5'11\"",
                                  "6'0\"","6'1\"","6'2\"","6'3\"","6'4\"","6'5\"","6'6\""].map(h => (
                                    <option key={h} value={h}>{h}</option>
                                ))}
                            </select>
                        </div>
                        <div className="md:col-span-2 space-y-2 border border-gray-200 dark:border-gray-700 p-3 rounded-md bg-slate-50 dark:bg-gray-800/50 relative group">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex justify-between">
                                <span>Current Location</span>
                                <button
                                    type="button"
                                    onClick={async (e) => {
                                        e.preventDefault();
                                        const btn = e.currentTarget;
                                        btn.innerText = "📍 Locating...";
                                        const { location, permissionDenied } = await detectGpsOrIpLocation();
                                        if (location && (location.city || location.state || location.lat !== undefined)) {
                                            if (location.city) handleChange('location', 'city', location.city);
                                            if (location.district || location.city) handleChange('location', 'district', location.district || '');
                                            if (location.state) handleChange('location', 'state', location.state);
                                            if (location.country) handleChange('location', 'country', location.country);
                                            if (location.lat !== undefined) handleChange('location', 'lat', location.lat);
                                            if (location.lng !== undefined) handleChange('location', 'lng', location.lng);
                                            if (location.source === 'gps') {
                                                btn.innerText = (location.city || location.state) ? "✅ Detected" : "📍 Enter City";
                                                if (location.city || location.state) {
                                                    toast.success(`Location detected: ${[location.city, location.state].filter(Boolean).join(', ')}`);
                                                } else {
                                                    toast.info("GPS coordinates saved, but city name could not be resolved. Please enter your city.");
                                                }
                                            } else if (permissionDenied) {
                                                btn.innerText = "✅ Approx";
                                                toast.info("GPS permission denied — auto-filled approximate city.");
                                            } else {
                                                btn.innerText = "✅ Approx";
                                                toast.info("Approximate city auto-filled — you can refine it anytime.");
                                            }
                                            setTimeout(() => { btn.innerText = "📍 Use GPS"; }, 2000);
                                        } else {
                                            toast.error(permissionDenied ? "Location permission denied." : "Could not fetch location details.");
                                            btn.innerText = "📍 Use GPS";
                                        }
                                    }}
                                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-bold bg-indigo-50 dark:bg-indigo-900/40 px-2 py-0.5 rounded transition-colors"
                                >
                                    📍 Use GPS
                                </button>
                            </label>

                            {/* Validation Error Message (India District warning or City/Country check) */}
                            {(!formData.location?.state && (!formData.location?.country || formData.location.country.toLowerCase().includes('india'))) && (
                                <p className="text-[10px] text-amber-600 mb-1 ml-1 font-medium flex items-center gap-1">
                                    ⚠️ GPS recommended to fetch exact city & state/region.
                                </p>
                            )}

                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    placeholder={formData.location?.country && !formData.location.country.toLowerCase().includes('india') ? "City (e.g. London / New York)" : "City (e.g. Mumbai)"}
                                    value={formData.location?.city || (typeof formData.location === 'string' ? formData.location : '')}
                                    onChange={e => handleChange('location', 'city', e.target.value)}
                                />
                                <Input
                                    placeholder={formData.location?.country && !formData.location.country.toLowerCase().includes('india') ? "County / Area (Optional)" : "District (e.g. Ranga Reddy)"}
                                    value={formData.location?.district || ''}
                                    onChange={e => handleChange('location', 'district', e.target.value)}
                                    className={`${(!formData.location?.district && (!formData.location?.country || formData.location.country.toLowerCase().includes('india'))) ? 'border-amber-300 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20' : ''}`}
                                />
                                <Input
                                    placeholder={formData.location?.country && !formData.location.country.toLowerCase().includes('india') ? "State / Province / Region" : "State (e.g. Telangana)"}
                                    value={formData.location?.state || ''}
                                    onChange={e => handleChange('location', 'state', e.target.value)}
                                    className={`${!formData.location?.state ? 'border-amber-300 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20' : ''}`}
                                />
                                <Input
                                    placeholder="Country (e.g. India, USA, UK)"
                                    value={formData.location?.country || ''}
                                    onChange={e => handleChange('location', 'country', e.target.value)}
                                />
                            </div>

                            {/* Live Location Radar Privacy Toggle */}
                            <div className="mt-2.5 pt-2 border-t border-gray-200 dark:border-gray-700/60 flex items-center justify-between">
                                <div>
                                    <span className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                                        📍 Share Live Location on Map Radar
                                    </span>
                                    <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                                        Allow verified singles near you to discover your profile on the live map radar.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const current = formData.location?.live_enabled !== false;
                                        handleChange('location', 'live_enabled', !current);
                                    }}
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none shrink-0 cursor-pointer ${
                                        formData.location?.live_enabled !== false ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'
                                    }`}
                                    title={formData.location?.live_enabled !== false ? "Live location is ON" : "Live location is OFF"}
                                >
                                    <span
                                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                            formData.location?.live_enabled !== false ? 'translate-x-6' : 'translate-x-1'
                                        }`}
                                    />
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Contact Information (New) */}
                <div>
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Contact Information</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Input label="Email Address (Verified — Read Only)" value={formData.email || ''} readOnly disabled className="opacity-70 cursor-not-allowed" />
                        <Input label="Phone Number" value={formData.phone || ''} onChange={e => handleChange('root', 'phone', e.target.value)} />
                    </div>
                </div>

                {/* Emergency Contact */}
                <div>
                    <h4 className="text-sm font-bold text-rose-600 dark:text-rose-400 border-b pb-2 mb-4 uppercase tracking-wide flex items-center gap-2">
                        🛡️ Emergency Contact (Safety)
                    </h4>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                        This person will be automatically notified if you go on a Date via the app and fail to respond to the automated Safety Check-in.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Input label="Contact Name" value={formData.metadata?.emergency_contact?.name || ''} onChange={e => handleChange('metadata', 'emergency_contact', { ...formData.metadata?.emergency_contact, name: e.target.value })} />
                        <Input label="Contact Phone" value={formData.metadata?.emergency_contact?.phone || ''} onChange={e => handleChange('metadata', 'emergency_contact', { ...formData.metadata?.emergency_contact, phone: e.target.value })} />
                        <Input label="Contact Email" value={formData.metadata?.emergency_contact?.email || ''} onChange={e => handleChange('metadata', 'emergency_contact', { ...formData.metadata?.emergency_contact, email: e.target.value })} className="md:col-span-2" />
                    </div>
                </div>

                {/* Horoscope (New) */}


                {/* Partner Preferences (New) */}
                <div>
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Partner Preferences</h4>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Expectations / Describe your ideal partner</label>
                            <textarea
                                className="w-full h-24 p-3 border rounded-md bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 focus:ring-1 focus:ring-indigo-500 text-sm"
                                placeholder="e.g. Someone who is ambitious, loves travel..."
                                value={formData.expectations || formData.prompt || ''}
                                onChange={e => handleChange('root', 'expectations', e.target.value)}
                            />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input label="Preferred Age Range" placeholder="e.g. 24-28" value={formData.partnerPreferences?.ageRange || ''} onChange={e => handleChange('partnerPreferences', 'ageRange', e.target.value)} />
                            <Input label="Preferred Height" placeholder="e.g. 5'2 - 5'6" value={formData.partnerPreferences?.heightRange || ''} onChange={e => handleChange('partnerPreferences', 'heightRange', e.target.value)} />
                            <Input label="Preferred Income" placeholder="e.g. $80K+ or > 10 LPA" value={formData.partnerPreferences?.income || ''} onChange={e => handleChange('partnerPreferences', 'income', e.target.value)} />
                            <Input label="Preferred Location" placeholder="e.g. Mumbai, Bangalore" value={formData.partnerPreferences?.location || ''} onChange={e => handleChange('partnerPreferences', 'location', e.target.value)} />
                        </div>
                    </div>
                </div>

                {/* Section: Lifestyle (New) */}
                <div>
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Lifestyle</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Diet</label>
                            <select
                                className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                value={formData.lifestyle?.diet || ''}
                                onChange={e => handleChange('lifestyle', 'diet', e.target.value)}
                            >
                                <option value="">Select Diet</option>
                                <option value="Veg">Veg</option>
                                <option value="Non-Veg">Non-Veg</option>
                                <option value="Vegan">Vegan</option>
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Smoking</label>
                            <select
                                className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                value={formData.lifestyle?.smoke || formData.lifestyle?.smoking || ''}
                                onChange={e => handleChange('lifestyle', 'smoke', e.target.value)}
                            >
                                <option value="">Select</option>
                                <option value="No">No</option>
                                <option value="Yes">Yes</option>
                                <option value="Occasionally">Occasionally</option>
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Drinking</label>
                            <select
                                className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                value={formData.lifestyle?.drink || formData.lifestyle?.drinking || ''}
                                onChange={e => handleChange('lifestyle', 'drink', e.target.value)}
                            >
                                <option value="">Select</option>
                                <option value="No">No</option>
                                <option value="Yes">Yes</option>
                                <option value="Occasionally">Occasionally</option>
                            </select>
                        </div>
                    </div>
                </div>

                {/* Section 2: Career */}
                <div className="space-y-4">
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Career & Education</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Input label="Profession" value={formData.career?.profession || ''} onChange={(e) => handleChange('career', 'profession', e.target.value)} />
                        <Input label="Company" value={formData.career?.company || ''} onChange={(e) => handleChange('career', 'company', e.target.value)} />
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Highest Education</label>
                            <select
                                className="w-full h-10 px-3 border rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-300 focus:ring-2 focus:ring-indigo-600 focus:outline-none"
                                value={formData.career?.education || ''}
                                onChange={(e) => handleChange('career', 'education', e.target.value)}
                            >
                                <option value="">Select Education</option>
                                <option value="High School">High School</option>
                                <option value="Bachelor's">Bachelor's</option>
                                <option value="Master's">Master's</option>
                                <option value="PhD">PhD</option>
                                <option value="Professional Degree">Professional Degree</option>
                            </select>
                        </div>
                        <Input label="College / Univ" value={formData.career?.college || ''} onChange={(e) => handleChange('career', 'college', e.target.value)} />
                        <Input label="Degree Details" value={formData.career?.degree || ''} onChange={(e) => handleChange('career', 'degree', e.target.value)} />
                        <Input label="Annual Income" value={formData.career?.income || ''} onChange={(e) => handleChange('career', 'income', e.target.value)} />
                    </div>
                </div>

                {/* Section 3: Religion & Horoscope */}
                <div className="space-y-4">
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Religion & Horoscope</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Religion</label>
                            <select
                                className="w-full h-10 px-3 border rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-200 dark:border-gray-700 focus:ring-1 focus:ring-indigo-500"
                                value={formData.religion?.religion || ''}
                                onChange={(e) => handleChange('religion', 'religion', e.target.value)}
                            >
                                <option value="">Select Religion</option>
                                {RELIGION_OPTIONS.map(opt => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                        <Input label="Caste" value={formData.religion?.caste || ''} onChange={(e) => handleChange('religion', 'caste', e.target.value)} />

                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Inter-Caste Marriage</label>
                            <select
                                className="w-full h-10 px-3 border rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-200 dark:border-gray-700 focus:ring-1 focus:ring-indigo-500"
                                value={formData.religion?.interCasteOpen || ''}
                                onChange={(e) => handleChange('religion', 'interCasteOpen', e.target.value)}
                            >
                                <option value="">Select Preference</option>
                                <option value="Yes, open to inter-caste">Yes, open to inter-caste</option>
                                <option value="No, strictly same caste">No, strictly same caste</option>
                                <option value="Open Details">Open Details</option>
                            </select>
                        </div>
                        <Input label="Gothra" value={formData.religion?.gothra || formData.horoscope?.gothra || ''} onChange={(e) => handleChange('religion', 'gothra', e.target.value)} />

                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Zodiac Sign</label>
                            <select
                                className="w-full h-10 px-3 border rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-200 dark:border-gray-700 focus:ring-1 focus:ring-indigo-500"
                                value={formData.horoscope?.zodiacSign || ''}
                                onChange={e => handleChange('horoscope', 'zodiacSign', e.target.value)}
                            >
                                <option value="">Select Zodiac Sign</option>
                                {ZODIAC_OPTIONS.map(opt => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Nakshatra</label>
                            <input
                                list="nakshatra-options"
                                className="w-full h-10 px-3 border rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-200 dark:border-gray-700 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                                value={formData.horoscope?.nakshatra || ''}
                                onChange={(e) => handleChange('horoscope', 'nakshatra', e.target.value)}
                                placeholder="Select or type your Nakshatra"
                            />
                            <datalist id="nakshatra-options">
                                {['Ashwini','Bharani','Krittika','Rohini','Mrigashirsha','Ardra','Punarvasu','Pushya','Ashlesha','Magha','Purva Phalguni','Uttara Phalguni','Hasta','Chitra','Swati','Vishakha','Anuradha','Jyeshtha','Mula','Purva Ashadha','Uttara Ashadha','Shravana','Dhanishta','Shatabhisha','Purva Bhadrapada','Uttara Bhadrapada','Revati'].map(n => (
                                    <option key={n} value={n} />
                                ))}
                            </datalist>
                        </div>

                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Manglik</label>
                            <select
                                className="w-full h-10 px-3 border rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-200 dark:border-gray-700 focus:ring-1 focus:ring-indigo-500"
                                value={formData.horoscope?.manglik || ''}
                                onChange={(e) => handleChange('horoscope', 'manglik', e.target.value)}
                            >
                                <option value="">Select</option>
                                <option value="No">No</option>
                                <option value="Yes">Yes</option>
                                <option value="Don't Know">Don't Know</option>
                            </select>
                        </div>

                        <Input label="Birth Place" value={formData.horoscope?.birthPlace || ''} onChange={(e) => handleChange('horoscope', 'birthPlace', e.target.value)} />
                        <Input label="Time of Birth" value={formData.horoscope?.birthTime || ''} onChange={(e) => handleChange('horoscope', 'birthTime', e.target.value)} />
                    </div>
                </div>

                {/* Section 4: Family Details */}
                <div className="space-y-4">
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Family Background</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Input label="Father's Job" value={formData.family?.fatherOccupation || ''} onChange={(e) => handleChange('family', 'fatherOccupation', e.target.value)} />
                        <Input label="Mother's Job" value={formData.family?.motherOccupation || ''} onChange={(e) => handleChange('family', 'motherOccupation', e.target.value)} />
                        <Input label="Brothers" type="number" value={formData.family?.brothers || ''} onChange={(e) => handleChange('family', 'brothers', e.target.value)} />
                        <Input label="Sisters" type="number" value={formData.family?.sisters || ''} onChange={(e) => handleChange('family', 'sisters', e.target.value)} />
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Family Type</label>
                            <select
                                className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                value={formData.family?.type || formData.family?.familyType || 'Nuclear'}
                                onChange={(e) => handleChange('family', 'type', e.target.value)}
                            >
                                <option value="Nuclear">Nuclear</option>
                                <option value="Joint">Joint</option>
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Family Values</label>
                            <select
                                className="w-full h-10 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-1 focus:ring-indigo-500"
                                value={formData.family?.values || formData.family?.familyValues || 'Moderate'}
                                onChange={(e) => handleChange('family', 'values', e.target.value)}
                            >
                                <option value="Moderate">Moderate</option>
                                <option value="Traditional">Traditional</option>
                                <option value="Orthodox">Orthodox</option>
                                <option value="Liberal">Liberal</option>
                            </select>
                        </div>
                        <Input label="Native Place" value={formData.family?.nativePlace || ''} onChange={(e) => handleChange('family', 'nativePlace', e.target.value)} />
                    </div>
                </div>

                {/* Section 5: Hobbies */}
                <div className="space-y-4">
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 border-b pb-2 mb-4 uppercase tracking-wide">Interests</h4>
                    <div className="space-y-2">
                        <label className="text-sm font-medium">Hobbies (Comma separated)</label>
                        <textarea
                            className="w-full h-20 p-3 border rounded-md bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100"
                            value={formData.interests_raw ?? (Array.isArray(formData.interests) ? formData.interests.join(', ') : (formData.interests || ''))}
                            onChange={(e) => handleChange('root', 'interests_raw', e.target.value)}
                        />
                    </div>
                </div>
            </div> {/* End of form fields */}
            </div> {/* End of scrollable body */}

            <div className="sticky bottom-0 bg-gray-50/95 dark:bg-gray-900/95 backdrop-blur-md px-4 sm:px-6 py-2.5 sm:py-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-row items-center justify-end gap-2.5 sm:gap-3 border-t border-gray-200 dark:border-gray-800 flex-shrink-0 z-20 animate-in fade-in duration-300">
                <Button variant="outline" onClick={onCancel} className="flex-1 sm:flex-none sm:min-w-[100px] h-9 sm:h-10 text-xs sm:text-sm font-semibold rounded-lg">Cancel</Button>
                <Button onClick={handleSave} disabled={loading} className="flex-1 sm:flex-none sm:min-w-[120px] h-9 sm:h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg shadow-md">
                    {loading ? 'Saving...' : <><span className="hidden sm:inline">Save Changes</span><span className="sm:hidden">Save</span></>}
                </Button>
            </div>

            {/* Profile Photo Editor Modal */}
            {editingPhoto !== null && (
                <div className="fixed inset-0 z-[3000] bg-black/90 flex items-center justify-center p-0 sm:p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-gray-900 border-0 sm:border border-gray-800 w-full h-full sm:h-auto sm:max-h-[90vh] sm:rounded-3xl max-w-none sm:max-w-md overflow-hidden flex flex-col relative shadow-2xl">
                        
                        {/* Header */}
                        <div className="flex justify-between items-center px-6 py-4 pt-[max(1rem,env(safe-area-inset-top,0px))] sm:pt-4 border-b border-gray-800 text-white flex-shrink-0">
                            <h4 className="font-bold text-base">Edit Photo</h4>
                            <button 
                                onClick={() => setEditingPhoto(null)}
                                className="text-gray-400 hover:text-white p-1 hover:bg-gray-800 rounded-full transition-all"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Cropper Container */}
                        <div className="relative w-full h-[320px] sm:h-[300px] bg-black flex-shrink-0">
                            <div className="absolute inset-0">
                                {/* @ts-ignore */}
                                <Cropper
                                    image={editingPhoto}
                                    crop={crop}
                                    zoom={zoom}
                                    rotation={rotation}
                                    aspect={1}
                                    onCropChange={setCrop}
                                    onCropComplete={(_: any, pixels: any) => setCroppedAreaPixels(pixels)}
                                    onZoomChange={setZoom}
                                    onRotationChange={setRotation}
                                    showGrid={false}
                                    style={{
                                        mediaStyle: { filter: activeFilter !== 'none' ? activeFilter : 'none' }
                                    }}
                                />
                            </div>
                        </div>

                        {/* Controls & Presets */}
                        <div className="p-4 sm:p-5 bg-gray-900 space-y-4 border-t border-gray-800 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
                            {/* Zoom Slider */}
                            <div className="space-y-1.5">
                                <div className="flex justify-between text-xs font-bold text-gray-400">
                                    <span>ZOOM</span>
                                    <span>{zoom.toFixed(1)}x</span>
                                </div>
                                <input 
                                    type="range" min="1" max="3" step="0.1"
                                    value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))}
                                    className="w-full accent-indigo-500 bg-gray-800 h-1.5 rounded-lg cursor-pointer"
                                />
                            </div>

                            {/* Rotation Control */}
                            <div className="flex justify-between items-center">
                                <span className="text-xs font-bold text-gray-400">ROTATION</span>
                                <button
                                    onClick={() => setRotation(prev => (prev + 90) % 360)}
                                    className="flex items-center gap-1.5 text-xs font-bold text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-1.5 rounded-lg border border-indigo-500/20 transition-all active:scale-95"
                                >
                                    <RotateCw size={14} /> Rotate 90°
                                </button>
                            </div>

                            {/* Filter Presets Carousel */}
                            <div className="space-y-2">
                                <span className="text-xs font-bold text-gray-400 block">FILTERS</span>
                                <div className="flex gap-3 overflow-x-auto pb-1.5 no-scrollbar scroll-smooth">
                                    {PHOTO_FILTERS.map(f => (
                                        <div 
                                            key={f.name}
                                            onClick={() => setActiveFilter(f.filter)}
                                            className="flex flex-col items-center gap-1 cursor-pointer flex-shrink-0 group"
                                        >
                                            <div className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition-all duration-300 ${activeFilter === f.filter ? 'border-indigo-500 scale-105 shadow-md shadow-indigo-500/20' : 'border-transparent opacity-60 group-hover:opacity-100'}`}>
                                                <img 
                                                    src={editingPhoto} 
                                                    alt={`${f.name || 'Photo'} filter preview`}
                                                    className="w-full h-full object-cover"
                                                    style={{ filter: f.filter }}
                                                />
                                            </div>
                                            <span className={`text-[10px] font-medium transition-colors ${activeFilter === f.filter ? 'text-indigo-400 font-bold' : 'text-gray-400'}`}>
                                                {f.name.split(' ')[0]}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="flex gap-3 p-4 sm:p-5 bg-gray-950 border-t border-gray-800 flex-shrink-0 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                            <button 
                                onClick={() => setEditingPhoto(null)}
                                className="flex-1 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-200 hover:text-white font-bold text-sm transition-all border border-gray-700/60"
                            >
                                Cancel
                            </button>
                            <button 
                                disabled={isProcessingPhoto}
                                onClick={async () => {
                                    if (!croppedAreaPixels) return;
                                    setIsProcessingPhoto(true);
                                    try {
                                        const croppedBase64 = await getCroppedImg(
                                            editingPhoto,
                                            croppedAreaPixels,
                                            rotation,
                                            activeFilter
                                        );
                                        
                                        // Update photos array in state
                                        const idx = editingPhotoIdx;
                                        if (idx !== null) {
                                            const currentArr = formData.photos?.length > 0 ? formData.photos : [formData.photoUrl];
                                            const newPhotos = [...currentArr];
                                            newPhotos[idx] = croppedBase64;
                                            
                                            setOriginalPhotos(prev => ({
                                                ...prev,
                                                [croppedBase64]: editingPhoto
                                            }));

                                            setFormData((prev: any) => ({
                                                ...prev,
                                                photos: newPhotos,
                                                photoUrl: idx === 0 ? croppedBase64 : prev.photoUrl
                                            }));
                                            toast.success("Photo edited successfully!");
                                        }
                                        setEditingPhoto(null);
                                    } catch (err) {
                                        toast.error("Failed to process photo edits.");
                                        console.error(err);
                                    } finally {
                                        setIsProcessingPhoto(false);
                                    }
                                }}
                                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-600/25"
                            >
                                {isProcessingPhoto ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        Saving...
                                    </>
                                ) : (
                                    "Apply & Save"
                                )}
                            </button>
                        </div>

                    </div>
                </div>
            )}

            <GuruProfileInterviewModal
                isOpen={showGuruInterview}
                onClose={() => setShowGuruInterview(false)}
                onSaved={(data) => {
                    setFormData((prev: any) => ({
                        ...prev,
                        guruCompatibility: data.guruCompatibility,
                        aboutMe: (!prev.aboutMe || String(prev.aboutMe).trim().length < 15) && data.aboutMe ? data.aboutMe : prev.aboutMe,
                        bio: (!prev.bio || String(prev.bio).trim().length < 15) && data.aboutMe ? data.aboutMe : prev.bio,
                    }));
                }}
            />
        </div >
    );
}
