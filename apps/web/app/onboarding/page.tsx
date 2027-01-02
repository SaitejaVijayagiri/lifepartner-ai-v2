'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api, restorePersistentAuthSession } from '@/lib/api';
import ProfileWizard from '@/components/ProfileWizard';
import { useToast } from '@/components/ui/Toast';
import { Sparkles } from 'lucide-react';
import { Notifications, cacheSessionBackup } from '@/lib/notifications';
import { useAuth } from '@/context/AuthContext';

export default function OnboardingPage() {
    const router = useRouter();
    const { updateUser } = useAuth();
    const [loading, setLoading] = useState(false);
    const toast = useToast();
    const [authChecking, setAuthChecking] = useState(true);

    // Check if user is authenticated (restoring from native/cookie storage if localStorage was cleared)
    useEffect(() => {
        let cancelled = false;
        (async () => {
            let userId = typeof window !== 'undefined' ? localStorage.getItem('userId') : null;
            if (!userId) {
                const restored = await restorePersistentAuthSession().catch(() => null);
                userId = restored?.userId || localStorage.getItem('userId');
            }
            if (cancelled) return;
            if (!userId) {
                router.push('/register');
            } else {
                setAuthChecking(false);
            }
        })();
        return () => { cancelled = true; };
    }, [router]);

    const handleWizardComplete = async (data: any) => {
        try {
            setLoading(true);

            const parsedLat = data.lat !== undefined && data.lat !== '' ? parseFloat(String(data.lat)) : undefined;
            const parsedLng = data.lng !== undefined && data.lng !== '' ? parseFloat(String(data.lng)) : undefined;
            const normalizedInterests = Array.isArray(data.interests)
                ? data.interests.map((s: any) => String(s).trim()).filter(Boolean)
                : (typeof data.hobbies === 'string'
                    ? data.hobbies.split(',').map((s: string) => s.trim()).filter(Boolean)
                    : []);
            const trimmedExpectations = String(data.expectations || data.prompt || '').trim();

            // Transform wizard data to API structure
            const payload = {
                name: data.name,
                age: parseInt(data.age),
                dob: data.dob || undefined,
                gender: data.gender,
                height: data.height,
                location: {
                    city: data.city,
                    district: data.district,
                    state: data.state,
                    country: data.country,
                    ...(Number.isFinite(parsedLat) && Number.isFinite(parsedLng) ? { lat: parsedLat, lng: parsedLng } : {})
                },

                religion: {
                    religion: data.religion,
                    caste: data.caste,
                    interCasteOpen: typeof data.interCasteOpen === 'boolean'
                        ? (data.interCasteOpen ? 'Yes, open to inter-caste' : 'No, strictly same caste')
                        : (data.interCasteOpen || 'Open Details'),
                    gothra: data.gothra
                },

                horoscope: {
                    zodiacSign: data.zodiacSign,
                    nakshatra: data.nakshatra,
                    manglik: data.manglik,
                    birthTime: data.birthTime,
                    birthPlace: data.birthPlace  // was missing
                },

                career: {
                    profession: data.profession,
                    company: data.company,
                    education: data.education,
                    college: data.college,
                    degree: data.degree,
                    income: data.income
                },

                family: {
                    type: data.familyType,
                    values: data.familyValues,
                    fatherOccupation: data.fatherOccupation,
                    motherOccupation: data.motherOccupation,  // was missing
                    brothers: data.brothers,                   // was missing
                    sisters: data.sisters,                     // was missing
                    nativePlace: data.nativePlace
                },

                lifestyle: {
                    diet: data.diet,
                    smoke: data.smoke || 'No',
                    smoking: data.smoke || 'No',
                    drink: data.drink || 'No',
                    drinking: data.drink || 'No',
                    hobbies: data.hobbies || normalizedInterests.join(', ')
                },
                interests: normalizedInterests,

                prompt: trimmedExpectations,
                expectations: trimmedExpectations,
                aboutMe: data.aboutMe || '', // Bio — separate from partner expectations
                partnerPreferences: {
                    ageRange: data.partnerAgeRange,
                    heightRange: data.partnerHeightRange,
                    income: data.partnerIncome,
                    location: data.partnerLocation
                },

                motherTongue: data.motherTongue,
                maritalStatus: data.maritalStatus || "Single", // Added Marital Status
                managed_by: data.managed_by || "Self",
                photo_privacy: data.photo_privacy || "public",
                photos: data.photos || [],
                photoUrl: (Array.isArray(data.photos) && data.photos.length > 0 && typeof data.photos[0] === 'string' && !data.photos[0].startsWith('data:'))
                    ? data.photos[0]
                    : undefined
            };

            const saveRes = await api.profile.updateProfile(payload); // Updated to use correct endpoint
            if (saveRes && Array.isArray(saveRes.rejectedPhotos) && saveRes.rejectedPhotos.length > 0) {
                toast.error(saveRes.message || `${saveRes.rejectedPhotos.length} photo(s) could not be uploaded.`);
            }

            // Mark onboarding as completed in localStorage & sync updated user
            try {
                const storedUserStr = localStorage.getItem('user');
                const prevUser = storedUserStr ? JSON.parse(storedUserStr) : {};
                const updatedUser = {
                    ...prevUser,
                    id: localStorage.getItem('userId') || prevUser.id,
                    name: data.name,
                    gender: data.gender,
                    age: parseInt(data.age),
                    onboarding_completed: true
                };
                localStorage.setItem('user', JSON.stringify(updatedUser));
                localStorage.setItem('onboarding_completed', 'true');
                updateUser({
                    name: data.name,
                    gender: data.gender,
                    age: parseInt(data.age),
                    onboarding_completed: true
                });
                await cacheSessionBackup({
                    token: localStorage.getItem('token'),
                    userId: updatedUser.id,
                    user: updatedUser,
                    onboardingCompleted: true,
                });
            } catch (_) {}

            // Clear saved onboarding & pending signup drafts from localStorage after successful save
            localStorage.removeItem('lifepartner_onboarding_data');
            localStorage.removeItem('lifepartner_onboarding_step');
            localStorage.removeItem('matches_cache_v2');
            localStorage.removeItem('referralCode');
            localStorage.removeItem('pendingUserGender');
            localStorage.removeItem('pendingPhotoPrivacy');
            localStorage.removeItem('pendingUserAge');
            localStorage.removeItem('pendingUserName');

            // Collect push notification token for newly onboarded user
            Notifications.init().catch(console.error);
            try {
                if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
                    sessionStorage.removeItem('web_push_dismissed_session');
                    sessionStorage.setItem('lp_show_onboarding_push_hint', '1');
                }
            } catch (_) {}

            // Minimal delay just to ensure the success animation renders smoothly
            await new Promise(r => setTimeout(r, 400));
            router.replace('/dashboard');
        } catch (error: any) {
            console.error(error);
            toast.error(error.message || 'Failed to save profile. Please try again.');
            setLoading(false); // Only unset loading if it fails, otherwise keep it spinning until redirect
        }
    };

    if (loading) {
        return (
            <div className="fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-gray-950 overflow-hidden font-sans">
                {/* Glowing animated background */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-indigo-500/20 rounded-full blur-[100px] animate-pulse"></div>
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 bg-purple-500/20 rounded-full blur-[80px] animate-ping" style={{ animationDuration: '3s' }}></div>

                {/* Foreground content */}
                <div className="relative z-10 flex flex-col items-center">
                    <div className="relative w-28 h-28 mb-10">
                        {/* Outer Glow Ring */}
                        <div className="absolute inset-0 border-[6px] border-indigo-500/20 rounded-full"></div>
                        {/* Spinning Gradient Ring */}
                        <div className="absolute inset-0 border-[6px] border-indigo-400 border-t-purple-400 border-l-transparent border-b-transparent rounded-full animate-spin" style={{ animationDuration: '1s' }}></div>
                        {/* Center Icon */}
                        <div className="absolute inset-0 flex items-center justify-center text-indigo-200">
                            <Sparkles className="w-10 h-10 animate-pulse" />
                        </div>
                    </div>

                    <h2 className="text-4xl font-extrabold text-white mb-4 tracking-tight drop-shadow-lg">
                        Building Your Profile
                    </h2>

                    <div className="flex flex-col items-center space-y-3 text-indigo-200/80 font-medium text-lg">
                        <p className="animate-pulse">Analyzing compatibility factors...</p>
                        <p className="animate-pulse" style={{ animationDelay: '0.5s' }}>Generating AI match vectors...</p>
                        <p className="animate-pulse" style={{ animationDelay: '1s' }}>Securing your preferences...</p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-[100dvh] bg-gray-100 dark:bg-gray-950 flex flex-col items-center justify-start lg:justify-center p-0 md:p-6 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] font-sans z-[50]">
            {authChecking ? (
                <div className="text-center w-full h-[100dvh] flex flex-col justify-center items-center">
                    <div className="animate-spin h-12 w-12 border-4 border-indigo-600 border-t-transparent rounded-full mx-auto mb-4"></div>
                    <h2 className="text-xl font-bold dark:text-white">Loading...</h2>
                </div>
            ) : (
                <ProfileWizard onComplete={handleWizardComplete} />
            )}
        </div>
    );
}
