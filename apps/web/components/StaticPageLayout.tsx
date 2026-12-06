'use client';

import Link from 'next/link';
import Footer from '@/components/Footer';

export default function StaticPageLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen bg-slate-50 dark:bg-gray-900 flex flex-col font-sans text-slate-900 dark:text-gray-100">
            {/* Shared Navbar */}
            <nav className="flex items-center justify-between px-6 py-4 pt-[max(1rem,calc(env(safe-area-inset-top,0px)+1rem))] border-b border-gray-100 dark:border-gray-800 sticky top-0 z-50 backdrop-blur-md bg-white/90 dark:bg-gray-950/90">
                <Link href="/" className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-purple-600">
                    LifePartner AI
                </Link>
                <div className="flex items-center space-x-4">
                    <Link href="/login" className="text-sm font-medium text-gray-700 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400">Login</Link>
                    <Link href="/register" className="bg-indigo-600 text-white hover:bg-indigo-700 px-4 py-2 rounded-lg text-sm font-semibold transition-colors shadow-sm inline-block">
                        Sign Up Free
                    </Link>
                </div>
            </nav>

            {/* Main Content */}
            <main className="flex-1">
                {children}
            </main>

            {/* Shared Footer */}
            <Footer />
        </div>
    );
}
