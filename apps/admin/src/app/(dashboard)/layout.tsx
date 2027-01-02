'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, Users, Flag, LogOut, ShieldAlert, BadgeCheck, Loader2, IndianRupee, Menu, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const { user, isLoading: authLoading, logout } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/login');
        }
    }, [user, authLoading, router]);

    useEffect(() => {
        setMobileMenuOpen(false);
    }, [pathname]);

    // 1. Loading State
    if (authLoading) {
        return (
            <div className="flex items-center justify-center min-h-[100dvh] bg-gray-50">
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
            </div>
        );
    }

    // 2. Unauthenticated State
    if (!user) {
        return null;
    }

    // 3. Unauthorized State
    if (!user.is_admin) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[100dvh] bg-gray-50 text-center p-4">
                <ShieldAlert className="w-16 h-16 text-red-500 mb-4" />
                <h1 className="text-2xl font-bold text-gray-800">Access Restricted</h1>
                <p className="text-gray-600 mt-2 mb-6">You do not have permission to view this area.</p>
                <button onClick={logout} className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition">
                    Logout &amp; Switch Account
                </button>
            </div>
        );
    }

    // 4. Authenticated & Authorized State
    const navItems = [
        { name: 'Overview', href: '/', icon: LayoutDashboard },
        { name: 'Users', href: '/users', icon: Users },
        { name: 'Verifications', href: '/verifications', icon: BadgeCheck },
        { name: 'Reports', href: '/reports', icon: Flag },
        { name: 'Revenue', href: '/revenue', icon: IndianRupee },
    ];

    const renderNavContent = () => (
        <>
            <nav className="flex-1 p-4 space-y-2">
                {navItems.map((item) => {
                    const isActive = pathname === item.href;
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${isActive
                                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/30'
                                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                                }`}
                        >
                            <item.icon size={20} />
                            <span>{item.name}</span>
                        </Link>
                    );
                })}
            </nav>

            <div className="p-4 border-t border-slate-800">
                <button
                    onClick={logout}
                    className="flex items-center gap-3 w-full px-4 py-3 text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                >
                    <LogOut size={20} />
                    <span>Logout</span>
                </button>
                <div className="mt-4 px-4 text-xs text-slate-500 truncate">
                    {user.email}
                </div>
            </div>
        </>
    );

    return (
        <div className="flex h-[100dvh] bg-gray-100 overflow-hidden">
            {/* Desktop Sidebar */}
            <aside className="w-64 bg-slate-900 text-white hidden md:flex flex-col shrink-0">
                <div className="p-6 border-b border-slate-800 flex items-center gap-2">
                    <ShieldAlert className="text-red-500" />
                    <span className="font-bold text-xl">Admin Panel</span>
                </div>
                {renderNavContent()}
            </aside>

            {/* Mobile Drawer */}
            {mobileMenuOpen && (
                <div
                    className="fixed inset-0 z-50 bg-black/50 md:hidden flex"
                    onClick={() => setMobileMenuOpen(false)}
                >
                    <aside
                        className="w-64 max-w-[80vw] h-full bg-slate-900 text-white flex flex-col shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <ShieldAlert className="text-red-500" size={20} />
                                <span className="font-bold text-lg">Admin Panel</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setMobileMenuOpen(false)}
                                aria-label="Close navigation menu"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        {renderNavContent()}
                    </aside>
                </div>
            )}

            {/* Main Content */}
            <main className="flex-1 overflow-y-auto flex flex-col min-w-0">
                <header className="bg-white shadow-sm border-b px-4 md:px-8 py-3.5 md:py-4 sticky top-0 z-10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <button
                            type="button"
                            onClick={() => setMobileMenuOpen(true)}
                            aria-label="Open navigation menu"
                            aria-expanded={mobileMenuOpen}
                            className="md:hidden p-2 -ml-1 rounded-lg text-gray-700 hover:bg-gray-100"
                        >
                            <Menu size={22} />
                        </button>
                        <h1 className="text-lg md:text-xl font-bold text-gray-800 truncate">
                            {navItems.find(i => i.href === pathname)?.name || 'Dashboard'}
                        </h1>
                    </div>
                </header>
                <div className="p-4 md:p-8 flex-1 min-w-0">
                    {children}
                </div>
            </main>
        </div>
    );
}
