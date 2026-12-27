import express from 'express';
import crypto from 'crypto';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { trackFeatureActivity } from '../services/featureAnalytics';

const router = express.Router();

// ── Provider Config (Cashfree + Razorpay + PayPal) ─────────────────────────
type PaymentProvider = 'cashfree' | 'razorpay' | 'paypal';

function getCashfreeConfig() {
    const appId = process.env.CASHFREE_APP_ID || '';
    const secretKey = process.env.CASHFREE_SECRET_KEY || '';
    const env = (process.env.CASHFREE_ENV || 'TEST').toUpperCase();
    const baseUrl = env === 'PROD' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
    return {
        appId,
        secretKey,
        env,
        baseUrl,
        headers: {
            'x-client-id': appId,
            'x-client-secret': secretKey,
            'x-api-version': '2023-08-01',
            'Content-Type': 'application/json',
        },
    };
}

function getRazorpayConfig() {
    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    const authHeader = keyId && keySecret
        ? `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`
        : '';
    return {
        keyId,
        keySecret,
        webhookSecret,
        baseUrl: 'https://api.razorpay.com/v1',
        headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
        },
    };
}

function getPayPalConfig() {
    const clientId = process.env.PAYPAL_CLIENT_ID || '';
    const clientSecret = process.env.PAYPAL_CLIENT_SECRET || '';
    const webhookId = process.env.PAYPAL_WEBHOOK_ID || '';
    const env = (process.env.PAYPAL_ENV || 'SANDBOX').toUpperCase();
    const baseUrl = env === 'LIVE' || env === 'PROD'
        ? 'https://api-m.paypal.com'
        : 'https://api-m.sandbox.paypal.com';
    return {
        clientId,
        clientSecret,
        webhookId,
        env,
        baseUrl,
    };
}

function isPayPalConfigured(): boolean {
    const pp = getPayPalConfig();
    return Boolean(pp.clientId && pp.clientSecret);
}

function getActiveProvider(): PaymentProvider {
    const explicit = String(process.env.PAYMENT_PROVIDER || '').trim().toLowerCase();
    if (explicit === 'paypal') return 'paypal';
    if (explicit === 'razorpay') return 'razorpay';
    if (explicit === 'cashfree') return 'cashfree';

    const rzp = getRazorpayConfig();
    const cf = getCashfreeConfig();
    if (rzp.keyId && rzp.keySecret && cf.env !== 'PROD') {
        return 'razorpay';
    }
    if (isPayPalConfigured() && cf.env !== 'PROD') {
        return 'paypal';
    }
    return 'cashfree';
}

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
                parsed.hostname === 'lifepartner-ai.vercel.app')
        ) {
            return parsed.origin;
        }
    } catch {
        // Invalid Origin header; fall back to default frontend URL
    }
    return fallbackOrigin;
}

// Authoritative server-side catalog (never trust arbitrary client amounts)
const PREMIUM_PRICE_INR = 499;
const PREMIUM_PRICE_USD = '6.00';
const BOOST_PRICE_INR = 50;
const BOOST_PRICE_USD = '0.60';
const COIN_BUNDLES_BY_PRICE: Record<number, { coins: number; usd: string }> = {
    99: { coins: 100, usd: '1.20' },
    399: { coins: 500, usd: '4.80' },
    699: { coins: 1000, usd: '8.50' },
};

function resolveCatalogItem(rawAmount: unknown, rawType: unknown): {
    amount: number;
    amountUsd: string;
    type: 'COINS' | 'SUBSCRIPTION' | 'BOOST';
    coins: number;
} | null {
    const normalizedType = String(rawType || 'COINS').trim().toUpperCase();
    const numericAmount = Number(rawAmount);

    if (normalizedType === 'PREMIUM' || normalizedType === 'SUBSCRIPTION') {
        if (rawAmount !== undefined && (!Number.isFinite(numericAmount) || Math.abs(numericAmount - PREMIUM_PRICE_INR) >= 1)) {
            return null;
        }
        return { amount: PREMIUM_PRICE_INR, amountUsd: PREMIUM_PRICE_USD, type: 'SUBSCRIPTION', coins: 0 };
    }

    if (normalizedType === 'BOOST') {
        if (rawAmount !== undefined && (!Number.isFinite(numericAmount) || Math.abs(numericAmount - BOOST_PRICE_INR) >= 1)) {
            return null;
        }
        return { amount: BOOST_PRICE_INR, amountUsd: BOOST_PRICE_USD, type: 'BOOST', coins: 0 };
    }

    if (normalizedType === 'COINS') {
        if (!Number.isFinite(numericAmount)) return null;
        const matchedEntry = Object.entries(COIN_BUNDLES_BY_PRICE).find(
            ([price]) => Math.abs(numericAmount - Number(price)) < 1
        );
        if (!matchedEntry) return null;
        return {
            amount: Number(matchedEntry[0]),
            amountUsd: matchedEntry[1].usd,
            type: 'COINS',
            coins: matchedEntry[1].coins,
        };
    }

    return null;
}

function timingSafeHexOrBase64Equal(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

// ── PayPal OAuth Helper ────────────────────────────────────────────────────
async function getPayPalAccessToken(): Promise<string> {
    const pp = getPayPalConfig();
    if (!pp.clientId || !pp.clientSecret) {
        throw new Error('PayPal credentials are not configured');
    }
    const auth = Buffer.from(`${pp.clientId}:${pp.clientSecret}`).toString('base64');
    const resp = await fetch(`${pp.baseUrl}/v1/oauth2/token`, {
        signal: AbortSignal.timeout(10000),
        method: 'POST',
        headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
    });
    const data = await resp.json();
    if (!resp.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || 'Failed to obtain PayPal access token');
    }
    return data.access_token;
}

// ── Shared Idempotent Fulfillment ──────────────────────────────────────────
async function creditSuccessfulOrder(params: {
    provider: PaymentProvider;
    orderId: string;
    paymentId: string;
    userId: string;
    amountInr: number;
    currency: string;
    typeOverride?: 'COINS' | 'SUBSCRIPTION' | 'BOOST';
    coinsOverride?: number;
}) {
    const { provider, orderId, paymentId, userId, amountInr, currency, typeOverride, coinsOverride } = params;

    return await prisma.$transaction(async (tx) => {
        // Serialize concurrent verify + webhook fulfillment for the same orderId
        if (typeof (tx as any).$executeRaw === 'function') {
            await (tx as any).$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${String(orderId)}))`.catch(() => {});
        }
        const existing = await tx.transactions.findFirst({
            where: {
                metadata: {
                    path: ['orderId'],
                    equals: orderId,
                },
            },
        });

        if (existing) {
            return { success: true, message: 'Already processed', type: 'EXISTING' };
        }

        let type: 'COINS' | 'SUBSCRIPTION' | 'BOOST' = typeOverride || 'COINS';
        let coins = coinsOverride || 0;
        let description = '';

        if (!typeOverride) {
            if (Math.abs(amountInr - PREMIUM_PRICE_INR) < 1) {
                type = 'SUBSCRIPTION';
            } else if (Math.abs(amountInr - BOOST_PRICE_INR) < 1) {
                type = 'BOOST';
            } else {
                type = 'COINS';
            }
        }

        if (type === 'SUBSCRIPTION') {
            description = 'VIP Premium Membership (1 Year)';
        } else if (type === 'BOOST') {
            description = 'Profile Boost (30 Minutes)';
        } else {
            if (!coinsOverride) {
                const match = COIN_BUNDLES_BY_PRICE[Math.round(amountInr)];
                coins = match ? match.coins : Math.floor(amountInr);
            }
            description = `Purchased ${coins} Coins`;
        }

        if (type === 'COINS') {
            await tx.users.update({
                where: { id: userId },
                data: { coins: { increment: coins } },
            });
        } else if (type === 'SUBSCRIPTION') {
            const existingSub = await tx.users.findUnique({ where: { id: userId }, select: { premium_expiry: true } });
            const baseDate = existingSub?.premium_expiry && new Date(existingSub.premium_expiry).getTime() > Date.now()
                ? new Date(existingSub.premium_expiry)
                : new Date();
            baseDate.setFullYear(baseDate.getFullYear() + 1);

            await tx.users.update({
                where: { id: userId },
                data: {
                    is_premium: true,
                    premium_expiry: baseDate,
                    razorpay_customer_id: String(paymentId), // Stores latest payment reference
                },
            });
        } else if (type === 'BOOST') {
            const existingBoost = await tx.users.findUnique({ where: { id: userId }, select: { boost_expires_at: true } });
            const baseMs = Math.max(Date.now(), existingBoost?.boost_expires_at ? new Date(existingBoost.boost_expires_at).getTime() : 0);
            const thirtyMinutesFromBase = new Date(baseMs + 30 * 60000);

            await tx.users.update({
                where: { id: userId },
                data: {
                    is_boosted: true,
                    boost_expires_at: thirtyMinutesFromBase,
                },
            });
            try { require('./matches').matchCache.clear(); } catch (_) {}
        }

        const txRecord = await tx.transactions.create({
            data: {
                user_id: userId,
                type: type === 'COINS' ? 'DEPOSIT' : type,
                amount: Math.floor(amountInr),
                currency: currency || 'INR',
                description,
                metadata: { provider, orderId, paymentId, coins },
                status: 'SUCCESS',
            },
            include: { users: { select: { full_name: true, email: true } } },
        });

        try {
            const { getIO } = require('../socket');
            const io = getIO();
            io.to('admins').emit('admin:newTransaction', {
                ...txRecord,
                full_name: txRecord.users?.full_name,
                email: txRecord.users?.email,
            });
        } catch {
            // Ignore socket broadcast failures inside transaction
        }

        return { success: true, message: 'Payment Verified & Recorded', type, coins };
    });
}

// ── Public Gateway Status (no secrets) ─────────────────────────────────────
router.get('/config', (_req, res) => {
    const provider = getActiveProvider();
    res.json({
        provider,
        configured: provider === 'paypal'
            ? isPayPalConfigured()
            : provider === 'razorpay'
                ? Boolean(getRazorpayConfig().keyId && getRazorpayConfig().keySecret)
                : Boolean(getCashfreeConfig().appId && getCashfreeConfig().secretKey),
        paypalEnabled: isPayPalConfigured(),
    });
});

// ── Create Order (Authenticated) ───────────────────────────────────────────
router.post('/create-order', authenticateToken, async (req: any, res) => {
    try {
        const { amount, phone, name, type, provider: requestedProvider } = req.body;
        const userId = req.user.userId;

        const catalogItem = resolveCatalogItem(amount, type);
        if (!catalogItem) {
            return res.status(400).json({ error: 'Invalid payment plan or amount' });
        }

        const userRecord = await prisma.users.findUnique({
            where: { id: userId },
            select: { email: true, full_name: true, gender: true, is_premium: true },
        });

        const isFemaleVip = userRecord?.gender?.toLowerCase() === 'female';
        if (catalogItem.type === 'SUBSCRIPTION' && isFemaleVip) {
            return res.status(400).json({
                error: 'Queen VIP is 100% free for verified women! You already have complimentary lifetime VIP access.',
            });
        }

        const reqProv = String(requestedProvider || '').trim().toLowerCase();
        const provider: PaymentProvider =
            reqProv === 'paypal' || reqProv === 'razorpay' || reqProv === 'cashfree'
                ? reqProv
                : getActiveProvider();

        const safeName = name || userRecord?.full_name || 'User';
        const safeEmail = userRecord?.email || 'noreply@lifepartnerai.in';
        const safePhone = phone || '';
        const safeOrigin = resolveSafeReturnOrigin(typeof req.headers.origin === 'string' ? req.headers.origin : undefined);

        // ── PayPal Orders v2 (International USD) ───────────────────────────
        if (provider === 'paypal') {
            const pp = getPayPalConfig();
            if (!pp.clientId || !pp.clientSecret) {
                return res.status(503).json({ error: 'PayPal is not configured on the server.' });
            }

            const accessToken = await getPayPalAccessToken();
            const customPayload = JSON.stringify({
                userId: String(userId),
                type: catalogItem.type,
                coins: catalogItem.coins,
                amountInr: catalogItem.amount,
            });
            const description = catalogItem.type === 'SUBSCRIPTION'
                ? 'LifePartner AI VIP Premium Membership (1 Year)'
                : catalogItem.type === 'BOOST'
                    ? 'LifePartner AI Profile Boost (30 Minutes)'
                    : `LifePartner AI ${catalogItem.coins} Coins`;

            const response = await fetch(`${pp.baseUrl}/v2/checkout/orders`, {
        signal: AbortSignal.timeout(10000),
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation',
                },
                body: JSON.stringify({
                    intent: 'CAPTURE',
                    purchase_units: [
                        {
                            description,
                            custom_id: customPayload,
                            amount: {
                                currency_code: 'USD',
                                value: catalogItem.amountUsd,
                            },
                        },
                    ],
                    application_context: {
                        brand_name: 'LifePartner AI',
                        user_action: 'PAY_NOW',
                        shipping_preference: 'NO_SHIPPING',
                        return_url: `${safeOrigin}/dashboard?provider=paypal`,
                        cancel_url: `${safeOrigin}/dashboard?payment_cancelled=1`,
                    },
                }),
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data?.message || data?.details?.[0]?.description || 'PayPal API Failed');
            }

            const approveLink = Array.isArray(data?.links)
                ? data.links.find((l: any) => l.rel === 'approve')?.href
                : undefined;
            if (!approveLink) {
                throw new Error('PayPal did not return an approval URL');
            }

            trackFeatureActivity('monetization', { userId, req, action: `checkout_paypal_${catalogItem.type.toLowerCase()}`, throttleMs: 10_000 }).catch(() => {});

            return res.json({
                provider: 'paypal',
                order_id: data.id,
                approval_url: approveLink,
                currency: 'USD',
                amount_usd: catalogItem.amountUsd,
                amount_inr: catalogItem.amount,
                type: catalogItem.type,
                coins: catalogItem.coins,
            });
        }

        // ── Razorpay (India UPI + Cards + International Cards) ─────────────
        if (provider === 'razorpay') {
            const rzp = getRazorpayConfig();
            if (!rzp.keyId || !rzp.keySecret) {
                return res.status(503).json({ error: 'Razorpay is not configured on the server.' });
            }

            const receipt = `rcpt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
            const response = await fetch(`${rzp.baseUrl}/orders`, {
        signal: AbortSignal.timeout(10000),
                method: 'POST',
                headers: rzp.headers,
                body: JSON.stringify({
                    amount: catalogItem.amount * 100, // INR -> paise
                    currency: 'INR',
                    receipt,
                    notes: {
                        userId: String(userId),
                        type: catalogItem.type,
                        coins: String(catalogItem.coins),
                    },
                }),
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data?.error?.description || 'Razorpay API Failed');
            }

            trackFeatureActivity('monetization', { userId, req, action: `checkout_${catalogItem.type.toLowerCase()}`, throttleMs: 10_000 }).catch(() => {});

            return res.json({
                provider: 'razorpay',
                key_id: rzp.keyId,
                order_id: data.id,
                amount: data.amount,
                currency: data.currency || 'INR',
                type: catalogItem.type,
                coins: catalogItem.coins,
                user: {
                    name: safeName,
                    email: safeEmail,
                    phone: safePhone,
                },
            });
        }

        // ── Cashfree path (default) ────────────────────────────────────────
        const cf = getCashfreeConfig();
        const orderId = `order_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const safeType = encodeURIComponent(catalogItem.type);
        const safeCoins = encodeURIComponent(String(catalogItem.coins));

        const requestData = {
            order_amount: catalogItem.amount,
            order_currency: 'INR',
            order_id: orderId,
            customer_details: {
                customer_id: userId,
                customer_phone: safePhone || '9999999999',
                customer_name: safeName,
                customer_email: safeEmail,
            },
            order_meta: {
                return_url: `${safeOrigin}/dashboard?order_id=${encodeURIComponent(orderId)}&type=${safeType}&coins=${safeCoins}`,
            },
        };

        const response = await fetch(`${cf.baseUrl}/orders`, {
        signal: AbortSignal.timeout(10000),
            method: 'POST',
            headers: cf.headers,
            body: JSON.stringify(requestData),
        });

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.message || 'Cashfree API Failed');
        }

        trackFeatureActivity('monetization', { userId, req, action: `checkout_${catalogItem.type.toLowerCase()}`, throttleMs: 10_000 }).catch(() => {});
        return res.json({ provider: 'cashfree', ...data });
    } catch (error: any) {
        console.error('Create Order Error:', error.message);
        res.status(500).json({ error: error.message, details: error.response });
    }
});

// ── Cashfree Verification Helper ───────────────────────────────────────────
const verifyCashfreeOrderInternal = async (orderId: string, expectedUserId?: string) => {
    const normalizedOrderId = typeof orderId === 'string' ? orderId.trim() : '';
    if (!normalizedOrderId) {
        return { success: false, message: 'Invalid order ID' };
    }
    console.log(`Verifying Order: ${normalizedOrderId}`);

    const cf = getCashfreeConfig();
    const [paymentsResp, orderResp] = await Promise.all([
        fetch(`${cf.baseUrl}/orders/${encodeURIComponent(normalizedOrderId)}/payments`, {
            method: 'GET',
            headers: cf.headers,
        }),
        fetch(`${cf.baseUrl}/orders/${encodeURIComponent(normalizedOrderId)}`, {
            method: 'GET',
            headers: cf.headers,
        }),
    ]);

    if (paymentsResp.ok === false || orderResp.ok === false) {
        throw new Error('Failed to verify order with Cashfree');
    }

    const [payments, orderData] = await Promise.all([
        paymentsResp.json(),
        orderResp.json(),
    ]);

    if (!Array.isArray(payments)) {
        if (payments?.message) throw new Error(payments.message);
        throw new Error('Invalid response from Cashfree');
    }

    const orderCustomerId = orderData?.customer_details?.customer_id;
    if (!orderCustomerId || orderCustomerId === 'guest_user') {
        throw new Error('Cannot link payment to user');
    }
    if (expectedUserId && orderCustomerId !== expectedUserId) {
        return { success: false, message: 'Order does not belong to authenticated user' };
    }

    const successfulPayment = payments.find((p: any) => p.payment_status === 'SUCCESS');
    if (!successfulPayment) {
        return { success: false, message: 'Payment not successful yet' };
    }
    const paymentCurrency = String(successfulPayment.payment_currency || 'INR').toUpperCase();
    if (paymentCurrency !== 'INR') {
        return { success: false, message: `Unsupported payment currency: ${paymentCurrency}` };
    }

    return await creditSuccessfulOrder({
        provider: 'cashfree',
        orderId: normalizedOrderId,
        paymentId: String(successfulPayment.cf_payment_id),
        userId: orderCustomerId,
        amountInr: parseFloat(successfulPayment.payment_amount),
        currency: paymentCurrency,
    });
};

// ── Razorpay Verification Helper ───────────────────────────────────────────
const verifyRazorpayOrderInternal = async (params: {
    orderId: string;
    paymentId: string;
    signature?: string;
    expectedUserId?: string;
    skipSignatureCheck?: boolean;
}) => {
    const rzp = getRazorpayConfig();
    if (!rzp.keyId || !rzp.keySecret) {
        throw new Error('Razorpay credentials are not configured');
    }

    const orderId = String(params.orderId || '').trim();
    const paymentId = String(params.paymentId || '').trim();
    if (!orderId || !paymentId) {
        return { success: false, message: 'Missing Razorpay order or payment ID' };
    }

    if (!params.skipSignatureCheck) {
        const signature = String(params.signature || '').trim();
        if (!signature) {
            return { success: false, message: 'Missing Razorpay payment signature' };
        }
        const expectedSig = crypto
            .createHmac('sha256', rzp.keySecret)
            .update(`${orderId}|${paymentId}`)
            .digest('hex');
        if (!timingSafeHexOrBase64Equal(signature, expectedSig)) {
            return { success: false, message: 'Invalid Razorpay payment signature' };
        }
    }

    const [orderResp, paymentResp] = await Promise.all([
        fetch(`${rzp.baseUrl}/orders/${encodeURIComponent(orderId)}`, {
            method: 'GET',
            headers: rzp.headers,
            signal: AbortSignal.timeout(10000),
        }),
        fetch(`${rzp.baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
            method: 'GET',
            headers: rzp.headers,
            signal: AbortSignal.timeout(10000),
        }),
    ]);

    const [orderData, paymentData] = await Promise.all([
        orderResp.json(),
        paymentResp.json(),
    ]);

    if (!orderResp.ok) {
        throw new Error(orderData?.error?.description || 'Failed to fetch Razorpay order');
    }
    if (!paymentResp.ok) {
        throw new Error(paymentData?.error?.description || 'Failed to fetch Razorpay payment');
    }

    if (paymentData.order_id !== orderId) {
        return { success: false, message: 'Payment does not match order ID' };
    }

    const orderUserId = orderData?.notes?.userId;
    if (!orderUserId || orderUserId === 'guest_user') {
        throw new Error('Cannot link payment to user');
    }
    if (params.expectedUserId && orderUserId !== params.expectedUserId) {
        return { success: false, message: 'Order does not belong to authenticated user' };
    }

    if (paymentData.status !== 'captured') {
        return { success: false, message: 'Payment not captured yet' };
    }
    if (paymentData.currency && String(paymentData.currency).toUpperCase() !== 'INR') {
        return { success: false, message: 'Unsupported payment currency' };
    }

    const amountInr = Number(paymentData.amount) / 100;
    return await creditSuccessfulOrder({
        provider: 'razorpay',
        orderId,
        paymentId,
        userId: String(orderUserId),
        amountInr,
        currency: paymentData.currency || 'INR',
    });
};

// ── PayPal Capture & Verification Helper ───────────────────────────────────
const verifyPayPalOrderInternal = async (orderId: string, expectedUserId?: string) => {
    const pp = getPayPalConfig();
    const normalizedOrderId = String(orderId || '').trim();
    if (!normalizedOrderId) {
        return { success: false, message: 'Invalid PayPal order ID' };
    }

    const accessToken = await getPayPalAccessToken();
    const authHeaders = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };

    // 1. Fetch order to verify ownership before capturing
    const orderResp = await fetch(`${pp.baseUrl}/v2/checkout/orders/${encodeURIComponent(normalizedOrderId)}`, {
        signal: AbortSignal.timeout(10000),
        method: 'GET',
        headers: authHeaders,
    });
    let orderData = await orderResp.json();
    if (!orderResp.ok) {
        throw new Error(orderData?.message || 'Failed to fetch PayPal order');
    }

    const purchaseUnit = orderData?.purchase_units?.[0];
    let customMeta: any = null;
    try {
        customMeta = purchaseUnit?.custom_id ? JSON.parse(purchaseUnit.custom_id) : null;
    } catch {
        customMeta = null;
    }

    const orderUserId = customMeta?.userId;
    if (!orderUserId || orderUserId === 'guest_user') {
        throw new Error('Cannot link PayPal payment to user');
    }
    if (expectedUserId && String(orderUserId) !== String(expectedUserId)) {
        return { success: false, message: 'Order does not belong to authenticated user' };
    }

    // 2. Capture if approved but not yet captured (idempotent via PayPal-Request-Id)
    if (orderData.status === 'APPROVED') {
        const capResp = await fetch(`${pp.baseUrl}/v2/checkout/orders/${encodeURIComponent(normalizedOrderId)}/capture`, {
            signal: AbortSignal.timeout(10000),
            method: 'POST',
            headers: {
                ...authHeaders,
                'PayPal-Request-Id': normalizedOrderId,
            },
        });
        const capData = await capResp.json();
        if (!capResp.ok) {
            const issue = capData?.details?.[0]?.issue;
            if (issue === 'ORDER_ALREADY_CAPTURED') {
                const refetchResp = await fetch(`${pp.baseUrl}/v2/checkout/orders/${encodeURIComponent(normalizedOrderId)}`, {
                    signal: AbortSignal.timeout(10000),
                    method: 'GET',
                    headers: authHeaders,
                });
                const refetchData = await refetchResp.json();
                if (!refetchResp.ok) {
                    throw new Error(refetchData?.message || 'Failed to fetch captured PayPal order');
                }
                orderData = refetchData;
            } else {
                throw new Error(capData?.message || 'Failed to capture PayPal payment');
            }
        } else {
            orderData = capData;
        }
    }

    if (orderData.status !== 'COMPLETED') {
        return { success: false, message: 'PayPal payment not completed yet' };
    }

    const capture = orderData?.purchase_units?.[0]?.payments?.captures?.[0];
    const captureId = capture?.id || normalizedOrderId;
    const paidCurrency = capture?.amount?.currency_code || purchaseUnit?.amount?.currency_code || 'USD';
    const amountInr = Number(customMeta?.amountInr) || 0;
    const typeOverride = (customMeta?.type === 'SUBSCRIPTION' || customMeta?.type === 'BOOST' || customMeta?.type === 'COINS')
        ? customMeta.type
        : undefined;
    const coinsOverride = Number(customMeta?.coins) || 0;

    return await creditSuccessfulOrder({
        provider: 'paypal',
        orderId: normalizedOrderId,
        paymentId: String(captureId),
        userId: String(orderUserId),
        amountInr,
        currency: paidCurrency,
        typeOverride,
        coinsOverride,
    });
};

// ── Client-Side Verification (Authenticated) ───────────────────────────────
router.post('/verify', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const {
            provider,
            orderId,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
        } = req.body || {};

        const isPayPal = provider === 'paypal';
        const isRazorpay = provider === 'razorpay' || Boolean(razorpay_order_id && razorpay_payment_id);

        const result = isPayPal
            ? await verifyPayPalOrderInternal(orderId, userId)
            : isRazorpay
                ? await verifyRazorpayOrderInternal({
                    orderId: razorpay_order_id || orderId,
                    paymentId: razorpay_payment_id,
                    signature: razorpay_signature,
                    expectedUserId: userId,
                })
                : await verifyCashfreeOrderInternal(orderId, userId);

        if (result.success) {
            return res.json(result);
        }
        return res.status(400).json({ error: result.message });
    } catch (error: any) {
        console.error('Verify Endpoint Error:', error.message);
        res.status(500).json({ error: 'Verification Failed' });
    }
});

// ── PayPal Webhook Handler ─────────────────────────────────────────────────
router.post('/webhook/paypal', async (req, res) => {
    try {
        const pp = getPayPalConfig();
        if (pp.webhookId && isPayPalConfigured()) {
            const accessToken = await getPayPalAccessToken();
            const verifyResp = await fetch(`${pp.baseUrl}/v1/notifications/verify-webhook-signature`, {
        signal: AbortSignal.timeout(10000),
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    transmission_id: req.headers['paypal-transmission-id'],
                    transmission_time: req.headers['paypal-transmission-time'],
                    cert_url: req.headers['paypal-cert-url'],
                    auth_algo: req.headers['paypal-auth-algo'],
                    transmission_sig: req.headers['paypal-transmission-sig'],
                    webhook_id: pp.webhookId,
                    webhook_event: req.body,
                }),
            });
            const verifyData = await verifyResp.json();
            if (!verifyResp.ok || verifyData?.verification_status !== 'SUCCESS') {
                console.warn('[Webhook:PayPal] Invalid webhook signature.');
                return res.status(401).json({ status: 'Unauthorized', error: 'Invalid webhook signature' });
            }
        } else if (process.env.NODE_ENV === 'production' && !process.env.JEST_WORKER_ID) {
            console.error('[Webhook:PayPal] PAYPAL_WEBHOOK_ID not set in production.');
            return res.status(503).json({ status: 'Unavailable', error: 'Webhook verification is not configured' });
        }

        const eventType = req.body?.event_type;
        const resource = req.body?.resource;
        const relatedOrderId =
            eventType === 'CHECKOUT.ORDER.APPROVED'
                ? resource?.id
                : resource?.supplementary_data?.related_ids?.order_id;

        if (
            (eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.APPROVED') &&
            relatedOrderId
        ) {
            await verifyPayPalOrderInternal(String(relatedOrderId));
            console.log(`[Webhook:PayPal] Processed ${eventType} for ${relatedOrderId}`);
        }

        res.json({ status: 'OK' });
    } catch (error) {
        console.error('[Webhook:PayPal] Error:', error);
        res.status(500).json({ status: 'Error' });
    }
});

// ── Razorpay Webhook Handler ───────────────────────────────────────────────
router.post('/webhook/razorpay', async (req, res) => {
    try {
        const rzp = getRazorpayConfig();
        const signature = req.headers['x-razorpay-signature'] as string | undefined;

        if (rzp.webhookSecret) {
            if (!signature) {
                console.warn('[Webhook:Razorpay] Missing signature header.');
                return res.status(401).json({ status: 'Unauthorized', error: 'Missing webhook signature' });
            }
            const rawBodyStr = (req as any).rawBody
                ? (req as any).rawBody.toString('utf8')
                : JSON.stringify(req.body);
            const expectedSig = crypto
                .createHmac('sha256', rzp.webhookSecret)
                .update(rawBodyStr)
                .digest('hex');
            if (!timingSafeHexOrBase64Equal(signature, expectedSig)) {
                console.warn('[Webhook:Razorpay] Invalid webhook signature.');
                return res.status(401).json({ status: 'Unauthorized', error: 'Invalid webhook signature' });
            }
        } else if (process.env.NODE_ENV === 'production' && !process.env.JEST_WORKER_ID) {
            console.error('[Webhook:Razorpay] RAZORPAY_WEBHOOK_SECRET not set in production.');
            return res.status(503).json({ status: 'Unavailable', error: 'Webhook secret is not configured' });
        }

        const event = req.body?.event;
        const paymentEntity = req.body?.payload?.payment?.entity;
        if (
            (event === 'payment.captured' || event === 'order.paid') &&
            paymentEntity?.order_id &&
            paymentEntity?.id
        ) {
            await verifyRazorpayOrderInternal({
                orderId: paymentEntity.order_id,
                paymentId: paymentEntity.id,
                skipSignatureCheck: true,
            });
            console.log(`[Webhook:Razorpay] Processed ${event} for ${paymentEntity.order_id}`);
        }

        res.json({ status: 'OK' });
    } catch (error) {
        console.error('[Webhook:Razorpay] Error:', error);
        res.status(500).json({ status: 'Error' });
    }
});

// ── Cashfree Webhook Handler ───────────────────────────────────────────────
router.post('/webhook', async (req, res) => {
    try {
        console.log('[Webhook:Cashfree] Received event:', req.body?.type || 'unknown');

        const cf = getCashfreeConfig();
        const signature = req.headers['x-webhook-signature'] as string | undefined;
        const timestamp = req.headers['x-webhook-timestamp'] as string | undefined;
        if (cf.secretKey) {
            if (!signature || !timestamp) {
                console.warn('[Webhook] Missing Cashfree signature/timestamp headers.');
                return res.status(401).json({ status: 'Unauthorized', error: 'Missing webhook signature headers' });
            }
            try {
                const rawBodyStr = (req as any).rawBody
                    ? (req as any).rawBody.toString('utf8')
                    : JSON.stringify(req.body);
                const expectedSig = crypto
                    .createHmac('sha256', cf.secretKey)
                    .update(`${timestamp}${rawBodyStr}`)
                    .digest('base64');
                if (!timingSafeHexOrBase64Equal(signature, expectedSig)) {
                    console.warn('[Webhook] Cashfree signature verification failed.');
                    return res.status(401).json({ status: 'Unauthorized', error: 'Invalid webhook signature' });
                }
            } catch (sigErr) {
                console.error('[Webhook] Signature verification error:', sigErr);
                return res.status(401).json({ status: 'Unauthorized', error: 'Signature verification error' });
            }
        } else {
            if (process.env.NODE_ENV === 'production' && !process.env.JEST_WORKER_ID) {
                console.error('[Webhook] CASHFREE_SECRET_KEY not set in production — rejecting webhook.');
                return res.status(503).json({ status: 'Unavailable', error: 'Webhook secret is not configured' });
            }
            console.warn('[Webhook] CASHFREE_SECRET_KEY not set — skipping signature verification (non-production).');
        }

        const data = req.body?.data;
        const orderId = data?.order?.order_id;

        if (orderId) {
            await verifyCashfreeOrderInternal(orderId);
            console.log(`Webhook Processed for ${orderId}`);
        }

        res.json({ status: 'OK' });
    } catch (error) {
        console.error('Webhook Error:', error);
        res.status(500).json({ status: 'Error' });
    }
});

export default router;
