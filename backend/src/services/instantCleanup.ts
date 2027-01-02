import { prisma } from '../prisma';
import { deleteFromR2 } from './r2Storage';
import { deleteFromCloudinary } from './cloudinaryStorage';

/**
 * Deletes expired Instant snaps (>24h old) in bounded batches and removes their
 * backing Cloudflare R2 or Cloudinary objects so DB and storage stay lean.
 */
export async function cleanupExpiredInstants(): Promise<number> {
    const BATCH_SIZE = 200;
    let totalDeleted = 0;

    try {
        while (true) {
            const expiredRows: Array<{ id: string; media_url: string | null }> = await prisma.$queryRawUnsafe(`
                SELECT id, media_url
                FROM instants
                WHERE expires_at IS NOT NULL AND expires_at < NOW()
                ORDER BY expires_at ASC
                LIMIT $1;
            `, BATCH_SIZE);

            if (!expiredRows || expiredRows.length === 0) break;

            for (const row of expiredRows) {
                const mediaUrl = row.media_url || '';
                if (mediaUrl.includes('r2.dev') || mediaUrl.includes('r2.cloudflarestorage.com') || mediaUrl.includes('/photo/r2/')) {
                    const match = mediaUrl.match(/instants\/[^\?#\s]+/);
                    if (match) {
                        await deleteFromR2(match[0]).catch(() => {});
                    }
                } else if (mediaUrl.includes('res.cloudinary.com')) {
                    const parts = mediaUrl.split('/upload/');
                    if (parts[1]) {
                        const publicId = parts[1].replace(/^v\d+\//, '').split('.')[0];
                        if (publicId) {
                            await deleteFromCloudinary(publicId).catch(() => {});
                        }
                    }
                }
            }

            const ids = expiredRows.map((r) => r.id);
            await prisma.$executeRawUnsafe(
                `DELETE FROM instants WHERE id = ANY($1::uuid[]);`,
                ids
            );

            totalDeleted += expiredRows.length;
            if (expiredRows.length < BATCH_SIZE) break;
        }
    } catch (err: any) {
        console.warn('[InstantCleanup] Cleanup warning:', err?.message || err);
    }

    return totalDeleted;
}
