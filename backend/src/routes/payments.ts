import express from 'express';
import crypto from 'crypto';
import { prisma } from '../prisma';

const router = express.Router();

const APP_ID = process.env.CASHFREE_APP_ID!;
const SECRET_KEY = process.env.CASHFREE_SECRET_KEY!;
// Use TEST keys -> Sandbox URL
const ENV = process.env.CASHFREE_ENV || "TEST";
const BASE_URL = ENV === "PROD" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";

const HEADERS = {
    'x-client-id': APP_ID,
    'x-client-secret': SECRET_KEY,
    'x-api-version': '2023-08-01',
    'Content-Type': 'application/json'
};

import { authenticateToken } from '../middleware/auth';
import { trackFeatureActivity } from '../services/featureAnalytics';

const TRUSTED_RETURN_ORIGINS = new Set([
    'https://www.lifepartnerai.in',
    'https://lifepartnerai.in',
    'http://localhost:3000',
    'http://localhost:3005',
]);

function resolveSafeReturnOrigin(originHeader?: string): string {
    const fallbackOrigin = process.env.FRONTEND_URL || 'https://www.lifepartnerai.in';
    if (!originHeader || typeof originHeader !== 'string') return fallbackOrigin;
    const trimmed = originHeader.trim();
    if (TRUSTED_RETURN_ORIGINS.has(trimmed)) return trimmed;
    try {
        const parsed = new URL(trimmed);
        if (
            parsed.protocol === 'https:' &&
            (parsed.hostname === 'lifepartnerai.in' ||
                parsed.hostname.endsWith('.lifepartnerai.in') ||
                parsed.hostname.endsWith('.vercel.app'))
        ) {
            return parsed.origin;
        }
    } catch {
        // Invalid Origin header; fall back to default frontend URL
    }
    return fallbackOrigin;
}

// Create Order (Authenticated)
router.post('/create-order', authenticateToken, async (req: any, res) => {
    try {
        const { amount, phone, name } = req.body;
        const userId = req.user.userId; // Secure User ID

        const numericAmount = Number(amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 500000) {
            return res.status(400).json({ error: "Invalid payment amount" });
        }

        // Fetch real user email & VIP status for Cashfree order (do not charge Female VIPs for free subscription)
        const userRecord = await prisma.users.findUnique({
            where: { id: userId },
            select: { email: true, full_name: true, gender: true, is_premium: true }
        });

        const isFemaleVip = userRecord?.gender?.toLowerCase() === 'female';
        if ((req.body.type === 'SUBSCRIPTION' || Math.abs(numericAmount - 499) < 1) && isFemaleVip) {
            return res.status(400).json({
                error: "Queen VIP is 100% free for verified women! You already have complimentary lifetime VIP access."
            });
        }

        const orderId = `order_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const safeOrigin = resolveSafeReturnOrigin(typeof req.headers.origin === 'string' ? req.headers.origin : undefined);
        const safeType = encodeURIComponent(String(req.body.type || 'COINS'));
        const safeCoins = encodeURIComponent(String(Number(req.body.coins) || 0));

        const requestData = {
            order_amount: numericAmount,
            order_currency: "INR",
            order_id: orderId,
            customer_details: {
                customer_id: userId,
                customer_phone: phone || "9999999999",
                customer_name: name || userRecord?.full_name || "User",
                customer_email: userRecord?.email || "noreply@lifepartnerai.in"
            },
            order_meta: {
                return_url: `${safeOrigin}/dashboard?order_id=${encodeURIComponent(orderId)}&type=${safeType}&coins=${safeCoins}`
            }
        };

        const response = await fetch(`${BASE_URL}/orders`, {
            method: 'POST',
            headers: HEADERS,
            body: JSON.stringify(requestData)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Cashfree API Failed");
        }

        trackFeatureActivity('monetization', { userId, req, action: `checkout_${String(req.body.type || 'coins').toLowerCase()}`, throttleMs: 10_000 }).catch(() => {});
        res.json(data);

    } catch (error: any) {
        console.error("Cashfree Create Order Error:", error.message);
        res.status(500).json({ error: error.message, details: error.response });
    }
});

// Helper: Verify and Record Payment safely
const verifyPaymentInternal = async (orderId: string, expectedUserId?: string) => {
    try {
        const normalizedOrderId = typeof orderId === 'string' ? orderId.trim() : '';
        if (!normalizedOrderId) {
            return { success: false, message: "Invalid order ID" };
        }
        console.log(`Verifying Order: ${normalizedOrderId}`);

        // 1. Fetch Authoritative Order & Payment Status from Cashfree (Server-to-Server)
        const [paymentsResp, orderResp] = await Promise.all([
            fetch(`${BASE_URL}/orders/${encodeURIComponent(normalizedOrderId)}/payments`, {
                method: 'GET',
                headers: HEADERS
            }),
            fetch(`${BASE_URL}/orders/${encodeURIComponent(normalizedOrderId)}`, {
                method: 'GET',
                headers: HEADERS
            })
        ]);

        const [payments, orderData] = await Promise.all([
            paymentsResp.json(),
            orderResp.json()
        ]);

        if (!Array.isArray(payments)) {
            if (payments?.message) throw new Error(payments.message);
            throw new Error("Invalid response from Cashfree");
        }

        const orderCustomerId = orderData?.customer_details?.customer_id;
        if (!orderCustomerId || orderCustomerId === 'guest_user') {
            throw new Error("Cannot link payment to user");
        }
        if (expectedUserId && orderCustomerId !== expectedUserId) {
            return { success: false, message: "Order does not belong to authenticated user" };
        }

        // 2. Check for SUCCESS
        const successfulPayment = payments.find((p: any) => p.payment_status === "SUCCESS");

        if (!successfulPayment) {
            return { success: false, message: "Payment not successful yet" };
        }

        // 3. Database Updates (Idempotent)
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.transactions.findFirst({
                where: {
                    metadata: {
                        path: ['orderId'],
                        equals: normalizedOrderId
                    }
                }
            });

            if (existing) {
                return { success: true, message: "Already processed", type: 'EXISTING' };
            }

            const userId = orderCustomerId;

            // Extract Value
            const paymentAmount = successfulPayment.payment_amount;
            const paymentCurrency = successfulPayment.payment_currency || 'INR';
            const amt = parseFloat(paymentAmount);

            let type = 'COINS';
            let coins = 0;
            let description = '';

            if (Math.abs(amt - 499) < 1) {
                type = 'SUBSCRIPTION';
                description = 'Premium Subscription (1 Year)';
            } else if (Math.abs(amt - 50) < 1) {
                type = 'BOOST';
                description = 'Profile Boost';
            } else {
                type = 'COINS';
                if (Math.abs(amt - 99) < 1) coins = 100;
                else if (Math.abs(amt - 399) < 1) coins = 500;
                else if (Math.abs(amt - 699) < 1) coins = 1000;
                else coins = Math.floor(amt);
                description = `Purchased ${coins} Coins`;
            }

            // EXECUTE UPDATES
            if (type === 'COINS') {
                await tx.users.update({
                    where: { id: userId },
                    data: { coins: { increment: coins } }
                });
            } else if (type === 'SUBSCRIPTION') {
                const oneYearFromNow = new Date();
                oneYearFromNow.setFullYear(oneYearFromNow.getFullYear() + 1);

                await tx.users.update({
                    where: { id: userId },
                    data: {
                        is_premium: true,
                        premium_expiry: oneYearFromNow,
                        razorpay_customer_id: String(successfulPayment.cf_payment_id) // Using generic field for payment ref
                    }
                });
            } else if (type === 'BOOST') {
                const thirtyMinutesFromNow = new Date(Date.now() + 30 * 60000);

                await tx.users.update({
                    where: { id: userId },
                    data: {
                        is_boosted: true,
                        boost_expires_at: thirtyMinutesFromNow
                        // No coin deduction, direct purchase
                    }
                });
            }

            // Log Transaction
            const txRecord = await tx.transactions.create({
                data: {
                    user_id: userId,
                    type: type === 'COINS' ? 'DEPOSIT' : type,
                    amount: Math.floor(amt), // Assuming atomic integer units
                    currency: paymentCurrency,
                    description: description,
                    metadata: { orderId, paymentId: successfulPayment.cf_payment_id, coins },
                    status: 'SUCCESS'
                },
                include: { users: { select: { full_name: true, email: true } } }
            });

            // Notify Admins (Fire & Forget inside transaction might be risky if tx fails, 
            // but here we are at the end, and socket failure shouldn't abort DB tx)
            try {
                // We need to require outside because getIO isn't available in tx context strictly 
                // but this is an async callback.
                const { getIO } = require('../socket');
                const io = getIO();
                io.emit('admin:newTransaction', {
                    ...txRecord,
                    full_name: txRecord.users?.full_name,
                    email: txRecord.users?.email
                });
            } catch (e) { /* ignore */ }

            return { success: true, message: "Payment Verified & Recorded" };
        });

    } catch (error: any) {
        console.error("Verify Internal Error:", error.message);
        throw error;
    }
};

// Client-Side Verification (called by frontend) - Authenticated
router.post('/verify', authenticateToken, async (req: any, res) => {
    try {
        const { orderId } = req.body;
        const userId = req.user.userId;

        const result = await verifyPaymentInternal(orderId, userId);

        if (result.success) {
            res.json(result);
        } else {
            res.status(400).json({ error: result.message });
        }
    } catch (error: any) {
        res.status(500).json({ error: "Verification Failed" });
    }
});

// Webhook Handler (called by Cashfree)
router.post('/webhook', async (req, res) => {
    try {
        console.log("Webhook Received:", JSON.stringify(req.body));

        // SECURITY: Verify Cashfree webhook signature (HMAC-SHA256 over timestamp + rawBody)
        const signature = req.headers['x-webhook-signature'] as string | undefined;
        const timestamp = req.headers['x-webhook-timestamp'] as string | undefined;
        if (SECRET_KEY) {
            if (!signature || !timestamp) {
                console.warn('[Webhook] Missing Cashfree signature/timestamp headers.');
                return res.status(401).json({ status: "Unauthorized", error: "Missing webhook signature headers" });
            }
            try {
                const rawBodyStr = (req as any).rawBody
                    ? (req as any).rawBody.toString('utf8')
                    : JSON.stringify(req.body);
                const expectedSig = crypto
                    .createHmac('sha256', SECRET_KEY)
                    .update(`${timestamp}${rawBodyStr}`)
                    .digest('base64');
                const sigBuf = Buffer.from(signature);
                const expectedBuf = Buffer.from(expectedSig);
                if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
                    console.warn('[Webhook] Cashfree signature verification failed.');
                    return res.status(401).json({ status: "Unauthorized", error: "Invalid webhook signature" });
                }
            } catch (sigErr) {
                console.error('[Webhook] Signature verification error:', sigErr);
                return res.status(401).json({ status: "Unauthorized", error: "Signature verification error" });
            }
        } else {
            if (process.env.NODE_ENV === 'production' && !process.env.JEST_WORKER_ID) {
                console.error('[Webhook] CASHFREE_SECRET_KEY not set in production — rejecting webhook.');
                return res.status(503).json({ status: "Unavailable", error: "Webhook secret is not configured" });
            }
            console.warn('[Webhook] CASHFREE_SECRET_KEY not set — skipping signature verification (non-production).');
        }

        const data = req.body?.data;
        const orderId = data?.order?.order_id;

        if (orderId) {
            // Trigger verification (Fire & Forget / Await)
            // We await to send 200 OK only if processed.
            await verifyPaymentInternal(orderId);
            console.log(`Webhook Processed for ${orderId}`);
        }

        res.json({ status: "OK" });

    } catch (error) {
        console.error("Webhook Error:", error);
        // Return 500 to force Cashfree retry if DB failed
        res.status(500).json({ status: "Error" });
    }
});

export default router;
