/**
 * Centralized frontend runtime configuration.
 * Prefer importing URLs and allowlists from here instead of duplicating literals.
 */

export const PRODUCTION_BACKEND_URL = 'https://lifepartner-backend-295663053086.asia-south1.run.app';
export const LOCAL_BACKEND_URL = 'http://localhost:4000';

export const ALLOWED_IMAGE_HOSTS = new Set([
    'pub-3b58a918534743dbadb291e05279a459.r2.dev',
    'media.lifepartnerai.in',
    'www.lifepartnerai.in',
    'lifepartnerai.in',
    'mxzflpidclfcdqrgimqn.supabase.co',
    'lh3.googleusercontent.com',
    'images.unsplash.com',
    'lifepartner-backend-295663053086.asia-south1.run.app',
]);

export function getBackendApiUrl(): string {
    const envUrl = process.env.NEXT_PUBLIC_API_URL;
    if (envUrl && !envUrl.includes('onrender.com')) {
        return envUrl.replace(/\/+$/, '');
    }
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        return LOCAL_BACKEND_URL;
    }
    return PRODUCTION_BACKEND_URL;
}

export function getSocketUrl(): string {
    const envUrl = process.env.NEXT_PUBLIC_SOCKET_URL || process.env.NEXT_PUBLIC_API_URL;
    if (envUrl && !envUrl.includes('onrender.com')) {
        return envUrl.replace(/\/+$/, '');
    }
    return getBackendApiUrl();
}
