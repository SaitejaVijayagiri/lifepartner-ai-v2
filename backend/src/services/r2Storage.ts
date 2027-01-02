/**
 * r2Storage.ts
 *
 * Cloudflare R2 Object Storage Service.
 * - S3-compatible API with ZERO egress bandwidth fees.
 * - Perfect for private chat media, sensitive UGC, profile pictures, and backups.
 * - Files are never scanned or terminated by third-party CDNs.
 *
 * Required environment variables in .env:
 *   R2_ACCOUNT_ID=your_cloudflare_account_id
 *   R2_ACCESS_KEY_ID=your_r2_access_key_id
 *   R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
 *   R2_BUCKET_NAME=lifepartner-media
 *   R2_PUBLIC_DOMAIN=https://media.lifepartnerai.in (optional: for public assets like avatars)
 */

import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as fs from 'fs';

let s3Client: S3Client | null = null;

export const isR2Configured = (): boolean => {
    return !!(
        process.env.R2_ACCOUNT_ID &&
        process.env.R2_ACCESS_KEY_ID &&
        process.env.R2_SECRET_ACCESS_KEY &&
        process.env.R2_BUCKET_NAME
    );
};

const getS3Client = (): S3Client => {
    if (!isR2Configured()) {
        throw new Error('Cloudflare R2 is not configured. Missing required R2_* environment variables.');
    }
    if (!s3Client) {
        const accountId = process.env.R2_ACCOUNT_ID!;
        s3Client = new S3Client({
            region: 'auto',
            endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
            credentials: {
                accessKeyId: process.env.R2_ACCESS_KEY_ID!,
                secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
            },
            forcePathStyle: true,
        });
    }
    return s3Client;
};

const PRIVATE_R2_PREFIXES = ['verifications/', 'chat/'];

const getBucketName = (): string => {
    const bucket = process.env.R2_BUCKET_NAME;
    if (!bucket) {
        throw new Error('R2_BUCKET_NAME environment variable is missing.');
    }
    return bucket;
};

/**
 * Resolves the dedicated private bucket for sensitive media (verifications/, chat/).
 * Falls back to R2_BUCKET_NAME only when R2_PRIVATE_BUCKET_NAME is not configured.
 */
export const getPrivateBucketName = (): string => {
    return (process.env.R2_PRIVATE_BUCKET_NAME || '').trim() || getBucketName();
};

const isPrivateR2Key = (key: string): boolean => {
    return PRIVATE_R2_PREFIXES.some((prefix) => key.startsWith(prefix));
};

const resolveBucketForKey = (key: string, forcePrivate?: boolean): string => {
    if (forcePrivate === true || isPrivateR2Key(key)) {
        return getPrivateBucketName();
    }
    return getBucketName();
};

const isValidR2Key = (key: string): boolean => {
    if (!key || typeof key !== 'string') return false;
    if (key.includes('..') || key.includes('\\') || /[\x00-\x1f]/.test(key)) return false;
    return true;
};

/**
 * Uploads a Buffer directly to Cloudflare R2.
 * @param buffer       File buffer
 * @param key          Storage path/filename (e.g. "chat/user123/photo.jpg")
 * @param contentType  MIME type (e.g. "image/jpeg", "video/mp4")
 * @param isPublic     If true and R2_PUBLIC_DOMAIN is configured, returns public URL.
 *                     If false, returns the pre-signed URL or key for private access.
 */
export const uploadBufferToR2 = async (
    buffer: Buffer,
    key: string,
    contentType: string = 'application/octet-stream',
    isPublic: boolean = false
): Promise<{ url: string; key: string } | null> => {
    if (!isR2Configured()) {
        console.warn('[Cloudflare R2] Not configured. Missing R2_* environment variables.');
        return null;
    }
    if (!isValidR2Key(key)) {
        console.warn('[Cloudflare R2] Rejected unsafe object key.');
        return null;
    }

    try {
        const client = getS3Client();
        const bucket = isPublic ? getBucketName() : getPrivateBucketName();

        await client.send(
            new PutObjectCommand({
                Bucket: bucket,
                Key: key,
                Body: buffer,
                ContentType: contentType,
                CacheControl: isPublic
                    ? 'public, max-age=31536000, immutable'
                    : 'private, max-age=3600',
            })
        );

        console.log(`✅ [Cloudflare R2] Uploaded buffer to ${bucket}: ${key}`);

        // If a public domain is configured and asset is explicitly public:
        const publicDomain = process.env.R2_PUBLIC_DOMAIN;
        if (isPublic && publicDomain) {
            const cleanDomain = publicDomain.replace(/\/+$/, '');
            return {
                url: `${cleanDomain}/${key}`,
                key,
            };
        }

        // For public assets (profile photos, stories): generate permanent URL via backend route
        if (isPublic) {
            const backendUrl = (process.env.BACKEND_URL || 'https://lifepartner-backend-295663053086.asia-south1.run.app').replace(/\/+$/, '');
            return {
                url: `${backendUrl}/photo/r2/${key}`,
                key,
            };
        }

        // For private media (e.g. chat, verifications), generate a secure pre-signed URL against the private bucket
        const presignedUrl = await getSignedDownloadUrl(key, 86400, true); // 24 hours
        return {
            url: presignedUrl || key,
            key,
        };
    } catch (e: any) {
        console.error(`❌ [Cloudflare R2] Upload failed for ${key}:`, e?.message || e);
        return null;
    }
};

/**
 * Uploads a base64 string to Cloudflare R2.
 */
export const uploadBase64ToR2 = async (
    base64Data: string,
    key: string,
    isPublic: boolean = true
): Promise<string | null> => {
    if (!isR2Configured()) return null;

    try {
        let cleanB64 = base64Data;
        let contentType = 'image/jpeg';

        if (base64Data.startsWith('data:')) {
            const match = base64Data.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
                contentType = match[1];
                cleanB64 = match[2];
            }
        }

        const buffer = Buffer.from(cleanB64, 'base64');
        const result = await uploadBufferToR2(buffer, key, contentType, isPublic);
        return result?.url || null;
    } catch (e: any) {
        console.error(`❌ [Cloudflare R2] Base64 upload failed for ${key}:`, e?.message || e);
        return null;
    }
};

/**
 * Generates a temporary, secure pre-signed download URL for a private R2 object.
 * Perfect for private 1-on-1 chat media without exposing files publicly.
 *
 * @param key             The storage key (e.g. "chat/user_123/xyz.jpg")
 * @param expiresInSeconds Duration until the URL expires (default: 300s / 5 mins)
 */
export const getSignedDownloadUrl = async (
    key: string,
    expiresInSeconds: number = 300,
    forcePrivate?: boolean
): Promise<string | null> => {
    if (!isR2Configured() || !isValidR2Key(key)) return null;

    try {
        const client = getS3Client();
        const bucket = resolveBucketForKey(key, forcePrivate);

        const command = new GetObjectCommand({
            Bucket: bucket,
            Key: key,
        });

        const signedUrl = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
        return signedUrl;
    } catch (e: any) {
        console.error(`❌ [Cloudflare R2] Failed to generate signed URL for ${key}:`, e?.message || e);
        return null;
    }
};

/**
 * Extracts a validated private R2 object key from:
 *   - canonical URI: r2://verifications/...
 *   - bare key:      verifications/...
 *   - legacy URL:    https://*.r2.dev/verifications/...
 *   - presigned URL: https://*.r2.cloudflarestorage.com/<bucket>/verifications/...
 * Returns null for non-R2 URLs, public prefixes, or unsafe keys.
 */
export const extractR2PrivateKey = (urlOrKey: string | null | undefined): string | null => {
    if (!urlOrKey || typeof urlOrKey !== 'string') return null;
    const raw = urlOrKey.trim();
    if (!raw || raw.startsWith('data:')) return null;

    let candidate = '';
    if (raw.startsWith('r2://')) {
        candidate = raw.slice('r2://'.length).replace(/^\/+/, '');
    } else if (PRIVATE_R2_PREFIXES.some((p) => raw.startsWith(p))) {
        candidate = raw;
    } else if (raw.includes('.r2.dev/') || raw.includes('.r2.cloudflarestorage.com/')) {
        try {
            const parsed = new URL(raw);
            const pathNoSlash = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
            const idx = PRIVATE_R2_PREFIXES
                .map((p) => pathNoSlash.indexOf(p))
                .find((i) => i >= 0);
            if (idx !== undefined && idx >= 0) {
                candidate = pathNoSlash.slice(idx);
            }
        } catch {
            return null;
        }
    }

    if (!candidate) return null;
    if (!isValidR2Key(candidate)) return null;
    if (!PRIVATE_R2_PREFIXES.some((p) => candidate.startsWith(p))) return null;
    return candidate;
};

/**
 * Generates a fresh short-lived pre-signed download URL for a private R2 object.
 * Defaults to 900s (15 minutes) following least-privilege access standards.
 * Non-R2 values (e.g., base64 or external URLs) are returned unchanged.
 */
export const resolvePrivateR2Url = async (
    urlOrKey: string | null | undefined,
    expiresInSeconds: number = 900
): Promise<string> => {
    if (!urlOrKey || typeof urlOrKey !== 'string') return '';
    const key = extractR2PrivateKey(urlOrKey);
    if (!key || !isR2Configured()) return urlOrKey;
    const signed = await getSignedDownloadUrl(key, expiresInSeconds, true);
    return signed || urlOrKey;
};

/**
 * Uploads a private base64 asset to R2 and returns its canonical key URI (`r2://<key>`),
 * avoiding persisting expiring presigned URLs or signing parameters in the database.
 */
export const uploadBase64ToR2PrivateKey = async (
    base64Data: string,
    key: string
): Promise<string | null> => {
    if (!isR2Configured() || !isValidR2Key(key)) return null;

    try {
        let cleanB64 = base64Data;
        let contentType = 'image/jpeg';

        if (base64Data.startsWith('data:')) {
            const match = base64Data.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
                contentType = match[1];
                cleanB64 = match[2];
            }
        }

        const buffer = Buffer.from(cleanB64, 'base64');
        const client = getS3Client();
        const bucket = getPrivateBucketName();

        await client.send(
            new PutObjectCommand({
                Bucket: bucket,
                Key: key,
                Body: buffer,
                ContentType: contentType,
                CacheControl: 'private, max-age=3600',
            })
        );

        console.log(`✅ [Cloudflare R2] Uploaded private object to ${bucket}: ${key}`);
        return `r2://${key}`;
    } catch (e: any) {
        console.error(`❌ [Cloudflare R2] Private base64 upload failed for ${key}:`, e?.message || e);
        return null;
    }
};

/**
 * Deletes an object from Cloudflare R2 by key.
 */
export const deleteFromR2 = async (key: string, forcePrivate?: boolean): Promise<boolean> => {
    if (!isR2Configured() || !isValidR2Key(key)) return false;

    try {
        const client = getS3Client();
        const bucket = resolveBucketForKey(key, forcePrivate);

        await client.send(
            new DeleteObjectCommand({
                Bucket: bucket,
                Key: key,
            })
        );
        console.log(`🗑️ [Cloudflare R2] Deleted object from ${bucket}: ${key}`);
        return true;
    } catch (e: any) {
        console.error(`❌ [Cloudflare R2] Delete failed for ${key}:`, e?.message || e);
        return false;
    }
};

/**
 * Retrieves an object stream and metadata from Cloudflare R2 by key.
 */
export const getObjectFromR2 = async (key: string, forcePrivate?: boolean): Promise<{ body: any; contentType: string } | null> => {
    if (!isR2Configured() || !isValidR2Key(key)) return null;

    try {
        const client = getS3Client();
        const bucket = resolveBucketForKey(key, forcePrivate);

        const response = await client.send(
            new GetObjectCommand({
                Bucket: bucket,
                Key: key,
            })
        );

        return {
            body: response.Body,
            contentType: response.ContentType || 'image/jpeg',
        };
    } catch (e: any) {
        console.error(`❌ [Cloudflare R2] Get object failed for ${key}:`, e?.message || e);
        return null;
    }
};
