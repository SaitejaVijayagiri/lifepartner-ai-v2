import { load } from '@cashfreepayments/cashfree-js';
import { api } from '@/lib/api';
import { getCashfreeMode } from '@/lib/notifications';

declare global {
    interface Window {
        Razorpay?: any;
    }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

function loadRazorpayScript(): Promise<boolean> {
    if (typeof window === 'undefined') return Promise.resolve(false);
    if (window.Razorpay) return Promise.resolve(true);
    if (razorpayScriptPromise) return razorpayScriptPromise;

    razorpayScriptPromise = new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        script.onload = () => resolve(true);
        script.onerror = () => {
            razorpayScriptPromise = null;
            resolve(false);
        };
        document.body.appendChild(script);
    });

    return razorpayScriptPromise;
}

export async function openGatewayCheckout(
    orderRes: any,
    options: {
        description: string;
        onVerified: (verifyRes: any) => void;
        onDismiss?: () => void;
        onError: (err: Error) => void;
    }
) {
    if (orderRes?.provider === 'paypal') {
        if (!orderRes?.approval_url) {
            throw new Error('Failed to create PayPal approval URL.');
        }
        let parsedApprovalUrl: URL;
        try {
            parsedApprovalUrl = new URL(orderRes.approval_url);
        } catch {
            throw new Error('Invalid PayPal approval URL.');
        }
        const host = parsedApprovalUrl.hostname.toLowerCase();
        const isAllowedPayPalHost = host === 'paypal.com' || host.endsWith('.paypal.com');
        if (parsedApprovalUrl.protocol !== 'https:' || !isAllowedPayPalHost) {
            throw new Error('Untrusted PayPal approval URL.');
        }
        window.location.href = parsedApprovalUrl.toString();
        return;
    }

    if (orderRes?.provider === 'razorpay') {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
            throw new Error('Failed to load Razorpay checkout SDK. Please check your internet connection.');
        }

        const rzp = new window.Razorpay({
            key: orderRes.key_id,
            amount: orderRes.amount,
            currency: orderRes.currency || 'INR',
            name: 'LifePartner AI',
            description: options.description,
            order_id: orderRes.order_id,
            prefill: {
                name: orderRes.user?.name || '',
                email: orderRes.user?.email || '',
                contact: orderRes.user?.phone || '',
            },
            theme: {
                color: '#4f46e5',
            },
            handler: async (response: any) => {
                try {
                    const verifyRes = await api.payments.verifyPayment({
                        provider: 'razorpay',
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature,
                    });
                    if (verifyRes?.success) {
                        options.onVerified(verifyRes);
                    } else {
                        options.onError(new Error(verifyRes?.error || 'Payment verification failed'));
                    }
                } catch (err: any) {
                    options.onError(err instanceof Error ? err : new Error(err?.message || 'Payment verification failed'));
                }
            },
            modal: {
                ondismiss: () => {
                    options.onDismiss?.();
                },
            },
        });

        rzp.on('payment.failed', (resp: any) => {
            options.onError(new Error(resp?.error?.description || 'Payment failed. Please try again.'));
        });

        rzp.open();
        return;
    }

    // Default: Cashfree Checkout
    if (!orderRes?.payment_session_id) {
        throw new Error('Failed to create payment session');
    }

    const cashfree = await load({
        mode: getCashfreeMode(),
    });

    await cashfree.checkout({
        paymentSessionId: orderRes.payment_session_id,
        redirectTarget: '_self',
    });
}
