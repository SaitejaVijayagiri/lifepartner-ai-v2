'use client';

export interface PhotoActionToast {
    error: (msg: string, action?: { label: string; onClick: () => void }) => void;
}

/**
 * Returns true when an API error indicates the user must upload a real profile photo first.
 */
export function isPhotoRequiredError(err: any): boolean {
    if (!err) return false;
    if (err?.data?.requiresPhoto === true || err?.requiresPhoto === true) return true;
    const msg = String(err?.message || err || '');
    return /upload at least one real profile photo|profile photo before/i.test(msg);
}

/**
 * Displays an error toast with a direct Upload Photo action when blocked by photo requirements.
 */
export function notifyIfPhotoRequired(
    err: any,
    toast: PhotoActionToast,
    onNavigateToUpload?: () => void
): boolean {
    if (!isPhotoRequiredError(err)) return false;
    const message = err?.message || 'Please upload at least one real profile photo before connecting.';
    toast.error(message, {
        label: 'Upload Photo',
        onClick: () => {
            if (onNavigateToUpload) {
                onNavigateToUpload();
                return;
            }
            if (typeof window !== 'undefined') {
                window.location.href = '/dashboard?tab=profile';
            }
        }
    });
    return true;
}
