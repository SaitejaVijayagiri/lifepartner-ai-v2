import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export const metadata: Metadata = {
    title: 'Refund & Cancellation Policy | LifePartner AI',
    description: 'Read the cancellation, refund, and instant digital fulfillment policy for LifePartner AI premium features and coin purchases.',
    keywords: ['refund policy', 'cancellation policy', 'lifepartner ai billing', 'razorpay refunds', 'cashfree refunds'],
    alternates: {
        canonical: 'https://www.lifepartnerai.in/refund-policy',
    }
};

export default function RefundPolicyPage() {
    return (
        <div className="min-h-[100dvh] bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
            <div className="p-6 sm:p-8 md:p-16 max-w-4xl mx-auto">
                <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline mb-6"
                >
                    <ArrowLeft size={16} /> Back to Home
                </Link>

                <h1 className="text-3xl font-bold mb-3 text-gray-900 dark:text-white">Cancellation and Refund Policy</h1>
                <p className="text-gray-500 dark:text-gray-400 text-sm mb-8">Last Updated: December 2026 | Electronic Policy in Compliance with Payment Aggregator Guidelines</p>

                <div className="max-w-none text-gray-700 dark:text-gray-300 space-y-6 leading-relaxed">
                    <section>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">1. Nature of Services &amp; Digital Fulfillment</h2>
                        <p>
                            LifePartner AI provides digital matchmaking, AI-powered compatibility analysis, and secure communication tools.
                            Upon successful payment through our authorized payment gateway partner (PayPal / Razorpay / Cashfree Payments), all digital items (such as LifePartner Coins) and Premium Subscriptions (such as Gold/VIP Membership) are <strong>credited and activated immediately (instant digital fulfillment)</strong> to your registered account wallet.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">2. Coin Purchases &amp; Consumables</h2>
                        <p>
                            &ldquo;LifePartner Coins&rdquo; are a digital virtual currency used exclusively within the LifePartner AI platform to unlock matchmaking features, audio/video calls, and direct interactions.
                            All purchases of Coins are final and non-refundable once credited. Coins hold no fiat cash value, cannot be redeemed for legal currency, and cannot be transferred between accounts.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">3. VIP Premium Membership &amp; Cancellations</h2>
                        <p>
                            The VIP Premium Membership (₹499 INR for 1 year) is a <strong>one-time payment</strong> with <strong>no automatic renewal or recurring auto-debit</strong>. Upon successful payment, all benefits are activated immediately and remain active until the 1-year expiry date. Because access is delivered digitally and immediately, we do not provide prorated or partial refunds for elapsed membership durations. Current plan details are listed on our <Link href="/pricing" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">Pricing page</Link>.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">4. Payment Failures &amp; Technical Error Refunds</h2>
                        <p>
                            In rare cases where your bank account or payment method is debited but the digital Coins or subscription are not credited to your account due to network or gateway technical issues:
                        </p>
                        <ul className="list-disc pl-5 space-y-1.5 mt-2">
                            <li><strong>Auto-Reversal:</strong> Most failed transactions are automatically reconciled by your issuing bank and the payment gateway (PayPal / Razorpay / Cashfree Payments) within <strong>5 to 7 business days</strong>.</li>
                            <li><strong>Manual Review:</strong> If your funds are debited and not credited after 24 hours, contact our billing desk at <a href="mailto:lifepartnerai.in@gmail.com" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">lifepartnerai.in@gmail.com</a> with your Payment Reference / Transaction ID and payment screenshot.</li>
                            <li><strong>Refund Processing:</strong> Validated refund requests will be initiated through our payment gateway (PayPal / Razorpay / Cashfree Payments) to the <strong>original payment method</strong> (UPI, debit/credit card, PayPal, or net banking) within <strong>48 hours</strong>, and typically reflect in your source account within <strong>5 to 7 business days</strong> depending on your bank.</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">5. Chargebacks &amp; Fraudulent Disputes</h2>
                        <p>
                            In accordance with payment aggregator and banking regulations, initiating unwarranted chargebacks without contacting support will result in temporary or permanent suspension of your account. In the case of disputed transactions, we provide verified system transaction logs, IP addresses, and digital delivery confirmations to the acquiring bank and payment gateway partner.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">6. Customer Support &amp; Grievance Contact</h2>
                        <p>
                            For any billing inquiries, payment confirmation delays, or refund queries, please contact our dedicated billing and customer support team:
                        </p>
                        <div className="bg-gray-50 dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 text-sm mt-2 space-y-1">
                            <p><strong>Support Email:</strong> <a href="mailto:lifepartnerai.in@gmail.com" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">lifepartnerai.in@gmail.com</a></p>
                            <p><strong>Support Phone:</strong> <a href="tel:+919014836399" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">+91 9014836399</a></p>
                            <p><strong>Response Time:</strong> Within 24-48 business hours</p>
                            <p><strong>Registered Address:</strong> 1-2-11, Near Bus stand, Mainroad, Opposite Union Bank, Jammikunta, Karimnagar, Telangana 505122, India</p>
                            <p><strong>Udyam Registration:</strong> UDYAM-TS-03-0090464</p>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}
