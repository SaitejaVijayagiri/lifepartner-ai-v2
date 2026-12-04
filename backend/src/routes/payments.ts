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

// Create Order (Authenticated)
router.post('/create-order', authenticateToken, async (req: any, res) => {
    try {
        const { amount, phone, name } = req.body;
        const userId = req.user.userId; // Secure User ID

        // Fetch real user email & VIP status for Cashfree order (do not charge Female VIPs for free subscription)
        const userRecord = await prisma.users.findUnique({
            where: { id: userId },
            select: { email: true, full_name: true, gender: true, is_premium: true }
        });

        const isFemaleVip = userRecord?.gender?.toLowerCase() === 'female';
        if ((req.body.type === 'SUBSCRIPTION' || Math.abs(Number(amount) - 499) < 1) && isFemaleVip) {
            return res.status(400).json({
                error: "Queen VIP is 100% free for verified women! You already have complimentary lifetime VIP access."
            });
        }

        const orderId = `order_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

        const requestData = {
            order_amount: amount,
            order_currency: "INR",
            order_id: orderId,
            customer_details: {
                customer_id: userId,
                customer_phone: phone || "9999999999",
                customer_name: name || userRecord?.full_name || "User",
                customer_email: userRecord?.email || "noreply@lifepartnerai.in"
            },
            order_meta: {
                return_url: `${req.headers.origin || process.env.FRONTEND_URL || 'https://www.lifepartnerai.in'}/dashboard?order_id=${orderId}&type=${req.body.type || 'COINS'}&coins=${req.body.coins || 0}`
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
        console.log(`Verifying Order: ${orderId}`);

        // 1. Fetch Authoritative Status from Cashfree (Server-to-Server)
        const response = await fetch(`${BASE_URL}/orders/${orderId}/payments`, {
            method: 'GET',
            headers: HEADERS
        });

        const payments = await response.json();

        if (!Array.isArray(payments)) {
            if (payments.message) throw new Error(payments.message);
            throw new Error("Invalid response from Cashfree");
        }

        // 2. Check for SUCCESS
        const successfulPayment = payments.find((p: any) => p.payment_status === "SUCCESS");

        if (!successfulPayment) {
            return { success: false, message: "Payment not successful yet" };
        }

        // 3. Database Updates (Idempotent)
        return await prisma.$transaction(async (tx) => {
            // Check if processed using queryRaw for JSON field or create a migration to add orderId column to transactions.
            // Currently transaction metadata is JSON. Prisma filtering on JSON:
            // where: { metadata: { path: ['orderId'], equals: orderId } }

            const existing = await tx.transactions.findFirst({
                where: {
                    metadata: {
                        path: ['orderId'],
                        equals: orderId
                    }
                }
            });

            if (existing) {
                return { success: true, message: "Already processed", type: 'EXISTING' };
            }

            // Fetch Order Details if needed
            let userId = expectedUserId;
            if (!userId) {
                const orderResp = await fetch(`${BASE_URL}/orders/${orderId}`, { headers: HEADERS });
                const orderData = await orderResp.json();
                userId = orderData.customer_details?.customer_id;

                if (!userId || userId === 'guest_user') throw new Error("Cannot link payment to user");
            }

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
            console.warn('[Webhook] CASHFREE_SECRET_KEY not set — skipping signature verification (unsafe).');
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
