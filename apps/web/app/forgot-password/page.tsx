'use client';

import { useState } from 'react';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Mail } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const toast = useToast();
    const [isLoading, setIsLoading] = useState(false);
    const [isSent, setIsSent] = useState(false);
    const router = useRouter();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);

        try {
            const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
            const envUrl = process.env.NEXT_PUBLIC_API_URL;
            const apiUrl = (envUrl && !envUrl.includes('onrender.com')) ? envUrl : (isLocal ? 'http://localhost:4000' : 'https://lifepartner-backend-295663053086.asia-south1.run.app');
            await axios.post(`${apiUrl}/auth/forgot-password`, { email });
            setIsSent(true);
        } catch (err: any) {
            console.error("Forgot Password Error:", err);
            const msg = err.response?.data?.error || err.message || "Something went wrong. Please try again.";
            toast.error(msg);
        } finally {
            setIsLoading(false);
        }
    };

    if (isSent) {
        return (
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col items-center justify-center p-4">
                <div className="w-full max-w-md bg-white dark:bg-gray-950 rounded-2xl shadow-xl p-8 text-center animate-in fade-in zoom-in duration-300">
                    <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Mail className="text-green-600 w-8 h-8" />
                    </div>
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">Check your Email</h2>
                    <p className="text-gray-600 dark:text-gray-300 mb-6">
                        We have sent a password reset OTP to <strong>{email}</strong>
                    </p>
                    <Link
                        href={`/reset-password?email=${encodeURIComponent(email)}`}
                        className="block w-full bg-indigo-600 text-white font-bold py-3 rounded-xl hover:bg-indigo-700 transition-colors"
                    >
                        Enter OTP
                    </Link>
                    <button
                        onClick={() => setIsSent(false)}
                        className="mt-4 text-sm text-gray-500 dark:text-gray-400 dark:text-gray-500 hover:text-gray-800 dark:text-gray-200"
                    >
                        Try different email
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-md bg-white dark:bg-gray-950 rounded-2xl shadow-xl p-8">
                <Link href="/login" className="inline-flex items-center text-gray-500 dark:text-gray-400 dark:text-gray-500 hover:text-gray-800 dark:text-gray-200 mb-6 transition-colors">
                    <ArrowLeft size={16} className="mr-1" /> Back to Login
                </Link>

                <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">Forgot Password?</h1>
                <p className="text-gray-600 dark:text-gray-300 mb-8">Enter your registered email address and we'll send you a code to reset your password.</p>

                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email Address</label>
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                            autoComplete="email"
                            placeholder="you@example.com"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full bg-indigo-600 text-white font-bold py-3 rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                    >
                        {isLoading ? (
                            <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                        ) : (
                            "Send Reset Code"
                        )}
                    </button>
                </form>
            </div>
        </div>
    );
}
