import cron from 'node-cron';
import { prisma } from '../prisma';
import { Resend } from 'resend';
import { withCronLock } from '../utils/cronLock';

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;
const SAFETY_EMAIL_FROM = process.env.EMAIL_FROM || 'LifePartner Safety <no-reply@lifepartnerai.in>';

export function initAngelTimer() {
    // Run every minute (guarded by distributed lease lock for multi-instance Cloud Run)
    cron.schedule('* * * * *', async () => {
        await withCronLock('angel_timer', 55, async () => {
            try {
                // 1. Find dates that started 45-50 mins ago and haven't triggered safety check yet
                const datesToPing: any[] = await prisma.$queryRaw<any[]>`
                    SELECT d.*, 
                           u.email as receiver_email, 
                           u.full_name as receiver_name,
                           u.phone as receiver_phone
                    FROM meet_dates d
                    JOIN users u ON d.receiver_id = u.id
                    WHERE d.status = 'accepted'
                      AND d.safety_check_triggered = false
                      AND d.date_time <= NOW() - INTERVAL '45 minutes'
                      AND d.date_time > NOW() - INTERVAL '50 minutes'
                    LIMIT 100
                `;

                for (const date of datesToPing) {
                    try {
                        const { getFirebaseApp } = require('../firebase');
                        const admin = getFirebaseApp();
                        const tokens = await prisma.device_tokens.findMany({
                            where: {
                                user_id: date.receiver_id,
                                OR: [
                                    { platform: { in: ['android', 'ios'] } },
                                    { platform: null }
                                ]
                            }
                        });

                        if (tokens.length > 0) {
                            const messages = tokens.map((t: any) => ({
                                token: t.token,
                                notification: {
                                    title: "🛡️ Safety Check-in",
                                    body: "You've been on your date for 45 minutes. Are you feeling safe? Tap here to confirm."
                                },
                                data: {
                                    type: "SAFETY_CHECK",
                                    dateId: date.id,
                                    click_action: "FLUTTER_NOTIFICATION_CLICK"
                                },
                                android: {
                                    priority: "high",
                                    notification: { channelId: "safety_channel", defaultSound: true, defaultVibrateTimings: true }
                                }
                            }));
                            await admin.messaging().sendEach(messages as any);
                        }
                    } catch (e) {
                        console.error('Angel Timer Push Error:', e);
                    }

                    // Mark as triggered so we don't spam
                    await prisma.$executeRaw`
                        UPDATE meet_dates SET safety_check_triggered = true WHERE id = ${date.id}::uuid
                    `;
                }

                // 2. Find dates triggered 15+ mins ago without safe/completed confirmation
                const datesToAlert: any[] = await prisma.$queryRaw<any[]>`
                    SELECT d.*, 
                           u.full_name as receiver_name,
                           u.id as receiver_id,
                           p.metadata as profile_metadata,
                           sender.full_name as partner_name,
                           sender.phone as partner_phone
                    FROM meet_dates d
                    JOIN users u ON d.receiver_id = u.id
                    JOIN profiles p ON p.user_id = u.id
                    JOIN users sender ON d.sender_id = sender.id
                    WHERE d.status = 'accepted'
                      AND d.safety_check_triggered = true
                      AND d.date_time <= NOW() - INTERVAL '60 minutes'
                      AND d.date_time > NOW() - INTERVAL '65 minutes'
                    LIMIT 100
                `;

                for (const date of datesToAlert) {
                    const metadata = typeof date.profile_metadata === 'string' ? JSON.parse(date.profile_metadata) : (date.profile_metadata || {});
                    const emergencyContact = metadata.emergency_contact;

                    if (emergencyContact && emergencyContact.email) {
                        // Claim row atomically before emailing so emergency contact gets at most one SOS email
                        const claimed: any[] = await prisma.$queryRaw<any[]>`
                            UPDATE meet_dates
                            SET status = 'sos', updated_at = now()
                            WHERE id = ${date.id}::uuid AND status = 'accepted'
                            RETURNING id
                        `;
                        if (!claimed || claimed.length === 0) continue;

                        if (!resend) {
                            console.warn('[AngelTimer] RESEND_API_KEY missing; skipping emergency SOS email.');
                            continue;
                        }

                        const escapeHtml = (val: any) => String(val ?? '')
                            .replace(/&/g, '&amp;')
                            .replace(/</g, '&lt;')
                            .replace(/>/g, '&gt;')
                            .replace(/"/g, '&quot;')
                            .replace(/'/g, '&#39;');
                        const safeReceiver = escapeHtml(date.receiver_name);
                        const safePartner = escapeHtml(date.partner_name);
                        const safeLocation = escapeHtml(date.location_name);

                        await resend.emails.send({
                            from: SAFETY_EMAIL_FROM,
                            to: emergencyContact.email,
                            subject: `🚨 URGENT: Safety Alert for ${String(date.receiver_name || 'User').replace(/[\r\n]/g, ' ')}`,
                            html: `
                                <h2>Safety Check Missed</h2>
                                <p><strong>${safeReceiver}</strong> went on a date 1 hour ago and missed their automated safety check-in.</p>
                                <h3>Date Details:</h3>
                                <ul>
                                    <li><strong>Partner Name:</strong> ${safePartner}</li>
                                    <li><strong>Location:</strong> ${safeLocation}</li>
                                    <li><strong>Started At:</strong> ${escapeHtml(new Date(date.date_time).toLocaleString())}</li>
                                </ul>
                                <p>Please try reaching out to them immediately. If you cannot reach them and are concerned, consider contacting local authorities.</p>
                            `
                        });
                    }
                }
            } catch (error) {
                console.error('Angel Timer Cron Error:', error);
            }
        });
    });
}
