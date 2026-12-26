import { getBackendApiUrl } from '@/lib/config';

export const FILTER_PRESETS = [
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

export function parseStoryReplyText(text: string) {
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

export const rotateSize = (width: number, height: number, rotation: number) => {
    const rotRad = (rotation * Math.PI) / 180;
    return {
        width: Math.abs(Math.sin(rotRad) * height) + Math.abs(Math.cos(rotRad) * width),
        height: Math.abs(Math.sin(rotRad) * width) + Math.abs(Math.cos(rotRad) * height),
    };
};

export const getCroppedImg = (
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

export const resolveMediaUrl = (url: string): string => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
        return url;
    }
    const base = getBackendApiUrl();
    return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const getYoutubeId = (text: string): string | null => {
    if (!text) return null;
    const standardMatch = text.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
    if (standardMatch) return standardMatch[1];

    const shortsMatch = text.match(/youtube\.com\/shorts\/([^"&?\/ ]{11})/i);
    if (shortsMatch) return shortsMatch[1];

    return null;
};
