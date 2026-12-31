import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

// Multer Config (Disk Storage for Stability + Large Files)
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, '../../uploads'); // Adjust path based on dist/src structure or just consistent root
        // In dev: src/middleware -> ../../uploads (root/uploads)
        // In prod: dist/middleware -> ../../uploads (root/uploads)

        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const nonce = crypto.randomBytes(4).toString('hex');
        const safeOriginal = path.basename(file.originalname || 'upload').replace(/[^a-zA-Z0-9.-]/g, '_');
        cb(null, `${Date.now()}-${nonce}-${safeOriginal}`);
    }
});

export const upload = multer({
    storage,
    // FIX: 500MB was dangerously high — a single malicious upload could OOM the Render free tier (512MB RAM).
    // Profile photos are compressed to ~200KB by the frontend canvas. Audio bios are <5MB. 15MB is ample.
    limits: { fileSize: 15 * 1024 * 1024 }, // 15MB max per file
    fileFilter: (req, file, cb) => {
        // Enforce safe file extensions to prevent executing arbitrary uploads
        const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.jfif', '.heic', '.heif', '.avif', '.mp4', '.mov', '.webm', '.mp3', '.wav', '.m4a', '.ogg', '.aac'];
        const mimeToExt: Record<string, string> = {
            'image/jpeg': '.jpg',
            'image/jpg': '.jpg',
            'image/jfif': '.jpg',
            'image/png': '.png',
            'image/webp': '.webp',
            'image/gif': '.gif',
            'image/heic': '.heic',
            'image/heif': '.heif',
            'image/avif': '.avif',
            'video/mp4': '.mp4',
            'video/quicktime': '.mov',
            'video/webm': '.webm',
            'audio/mpeg': '.mp3',
            'audio/wav': '.wav',
            'audio/mp4': '.m4a',
            'audio/ogg': '.ogg',
            'audio/aac': '.aac',
            'audio/webm': '.webm',
        };
        const rawExt = path.extname(file.originalname || '').toLowerCase();
        const mime = (file.mimetype || '').toLowerCase();
        const ext = rawExt || mimeToExt[mime] || '';

        if (!allowedExts.includes(ext)) {
            return cb(new Error(`Invalid file extension. Allowed: ${allowedExts.join(', ')}`));
        }

        const imageExts = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.jfif', '.heic', '.heif', '.avif']);
        const videoExts = new Set(['.mp4', '.mov', '.webm']);
        const audioExts = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.webm']);

        if (mime.startsWith('image/') && imageExts.has(ext)) {
            cb(null, true);
        } else if (mime.startsWith('video/') && videoExts.has(ext)) {
            cb(null, true);
        } else if (mime.startsWith('audio/') && audioExts.has(ext)) {
            cb(null, true);
        } else if (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/')) {
            cb(new Error('File extension does not match its media type.'));
        } else {
            cb(new Error('Only video, image, and audio mimetypes are allowed!'));
        }
    }
});
