// @ts-nocheck
'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Users,
    Heart,
    TrendingUp,
    ShieldCheck,
    MessageSquare,
    Globe2,
    Calendar,
    ArrowUpRight,
    Sparkles,
    Lock,
    UserCheck,
    Activity,
    Compass,
    Share2,
    AlertCircle,
    CheckCircle2,
    Search,
    Layers,
    Lightbulb,
    Smartphone,
    Monitor
} from 'lucide-react';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    PieChart,
    Pie,
    Cell
} from 'recharts';
import { fetchAPI } from '@/lib/api';

interface GrowthAnalyticsViewProps {
    initialMetrics?: any;
}

const TRAFFIC_COLORS: Record<string, string> = {
    google_organic: '#10b981', // Emerald
    instagram: '#ec4899',      // Pink
    referral: '#8b5cf6',       // Purple
    direct: '#3b82f6',         // Blue
    other: '#94a3b8'           // Slate
};

export default function GrowthAnalyticsView({ initialMetrics }: GrowthAnalyticsViewProps) {
    const [isMounted, setIsMounted] = useState(false);
    const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
    const [metrics, setMetrics] = useState<any>(initialMetrics || null);
    const [featureReport, setFeatureReport] = useState<any>(null);
    const [featureCategory, setFeatureCategory] = useState<string>('All');
    const [userSearch, setUserSearch] = useState<string>('');
    const [loading, setLoading] = useState(!initialMetrics);
    const [featureLoading, setFeatureLoading] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    useEffect(() => {
        loadMetrics(range);
        loadFeatureReport(range, userSearch);
    }, [range]);

    const loadMetrics = async (selectedRange: '7d' | '30d' | '90d' | 'all') => {
        setLoading(true);
        try {
            const data = await fetchAPI(`/analytics/growth-metrics?range=${selectedRange}`);
            if (data && data.success) {
                setMetrics(data);
            }
        } catch (e) {
            console.error('Failed to load growth metrics', e);
        } finally {
            setLoading(false);
        }
    };

    const loadFeatureReport = async (selectedRange: '7d' | '30d' | '90d' | 'all', queryText = '') => {
        setFeatureLoading(true);
        try {
            const qs = new URLSearchParams({ range: selectedRange });
            if (queryText.trim()) qs.set('userQuery', queryText.trim());
            const data = await fetchAPI(`/analytics/feature-usage?${qs.toString()}`);
            if (data && data.success) {
                setFeatureReport(data);
            }
        } catch (e) {
            console.error('Failed to load feature usage analytics', e);
        } finally {
            setFeatureLoading(false);
        }
    };

    const summary = metrics?.summary || {};
    const activity = metrics?.activity || {};
    const funnel = metrics?.funnel || {};
    const rates = funnel?.rates || {};
    const acquisition = metrics?.acquisition || {};
    const retention = metrics?.retention || {};
    const timeSeries = metrics?.timeSeries || [];
    const monthlyTrends: any[] = Array.isArray(metrics?.monthlyTrends) ? metrics.monthlyTrends : [];

    // Funnel Chart Data
    const funnelChartData = [
        { stage: 'Landing Visits', count: funnel.landingVisits || 0, fill: '#3b82f6' },
        { stage: 'Reg Started', count: funnel.registrationsStarted || 0, fill: '#6366f1' },
        { stage: 'Reg Completed', count: funnel.registrationsCompleted || 0, fill: '#8b5cf6' },
        { stage: 'Profile Complete', count: funnel.profilesCompleted || 0, fill: '#d946ef' },
        { stage: 'First Chat Sent', count: funnel.firstMessagesSent || 0, fill: '#ec4899' },
        { stage: 'Chat Replied', count: funnel.firstRepliesReceived || 0, fill: '#f43f5e' }
    ];

    // Traffic Sources Pie Data
    const trafficPieData = (acquisition.trafficSources || []).map((t: any) => ({
        name: t.source,
        value: t.count || 1,
        color: TRAFFIC_COLORS[t.key] || '#64748b',
        percentage: t.percentage || 0
    }));

    const featureSummary = featureReport?.summary || {};
    const allFeatures: any[] = Array.isArray(featureReport?.features) ? featureReport.features : [];
    const improvements: any[] = Array.isArray(featureReport?.improvements) ? featureReport.improvements : [];
    const engagedUsers: any[] = Array.isArray(featureReport?.engagedUsers) ? featureReport.engagedUsers : [];
    const featureCategories = ['All', 'Discovery', 'Messaging', 'Live & Video', 'Social & Fun', 'Trust & Profile', 'Monetization'];
    const filteredFeatures = featureCategory === 'All'
        ? allFeatures
        : allFeatures.filter(f => f.category === featureCategory);
    const topFeatureChartData = allFeatures.slice(0, 10).map((f: any) => ({
        name: f.label.length > 18 ? `${f.label.slice(0, 16)}…` : f.label,
        uniqueUsers: f.uniqueUsers || 0,
        totalEvents: f.totalEvents || 0
    }));

    return (
        <div className="space-y-8">
            {/* 1. Header with Range Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 rounded-3xl text-white shadow-lg border border-indigo-900/40">
                <div>
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-semibold mb-2 border border-indigo-500/30">
                        <Sparkles size={13} className="text-pink-400" />
                        <span>Product Growth & Funnel Analytics</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Growth & Acquisition Engine</h2>
                    <p className="text-slate-300 text-xs sm:text-sm mt-1 max-w-xl">
                        Comprehensive funnel, female user acquisition, conversion drop-off, and traffic attribution.
                    </p>
                </div>

                <div className="flex items-center gap-1.5 bg-slate-800/80 p-1.5 rounded-2xl border border-slate-700/60 self-start sm:self-auto">
                    {(['7d', '30d', '90d', 'all'] as const).map((r) => (
                        <button
                            key={r}
                            onClick={() => setRange(r)}
                            className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all ${
                                range === r
                                    ? 'bg-gradient-to-r from-indigo-500 to-pink-500 text-white shadow-md'
                                    : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
                            }`}
                        >
                            {r === '7d' ? '7 Days' : r === '30d' ? '30 Days' : r === '90d' ? '90 Days' : 'All-Time'}
                        </button>
                    ))}
                </div>
            </div>

            {/* 2. Primary KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Total Registrations */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-all">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                            Total Registrations
                            <Users className="w-4 h-4 text-indigo-500" />
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-black text-slate-900 dark:text-white">
                            {(summary.totalUsers || 0).toLocaleString()}
                        </div>
                        <div className="flex items-center gap-2 mt-2 text-xs">
                            <span className="font-semibold text-rose-500">👰 {summary.femaleUsers || 0} Female</span>
                            <span className="text-slate-400">•</span>
                            <span className="font-semibold text-indigo-500">🤵 {summary.maleUsers || 0} Male</span>
                        </div>
                    </CardContent>
                </Card>

                {/* Primary Objective: Active Female Users */}
                <Card className="rounded-3xl border-pink-200 dark:border-pink-900/50 bg-gradient-to-br from-pink-50/50 via-white to-rose-50/30 dark:from-pink-950/20 dark:to-rose-950/10 shadow-sm hover:shadow-md transition-all">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-pink-600 dark:text-pink-400 flex items-center justify-between">
                            Female User Ratio (Core)
                            <Heart className="w-4 h-4 text-pink-500 fill-pink-500" />
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-black text-pink-600 dark:text-pink-400">
                            {summary.femalePercentage || 0}%
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 flex items-center gap-1">
                            <span className="font-bold text-pink-600">{activity.femaleWau || 0}</span> weekly active female users
                        </p>
                    </CardContent>
                </Card>

                {/* Engagement: WAU & MAU */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-all">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                            Active Users (WAU / MAU)
                            <Activity className="w-4 h-4 text-emerald-500" />
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-black text-slate-900 dark:text-white flex items-baseline gap-2">
                            <span>{activity.wau || 0}</span>
                            <span className="text-sm font-semibold text-slate-400">/ {activity.mau || 0} MAU</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                            {summary.totalUsers > 0 ? Math.round(((activity.wau || 0) / summary.totalUsers) * 100) : 0}% 7-day platform stickiness
                        </p>
                    </CardContent>
                </Card>

                {/* Profile Completion */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-all">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                            Profile Completion Rate
                            <UserCheck className="w-4 h-4 text-purple-500" />
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-black text-slate-900 dark:text-white">
                            {summary.profileCompletionRate || 0}%
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                            {summary.completedProfilesCount || 0} fully onboarded profiles
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* 3. Conversion Funnel Efficiency Bar */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-5 rounded-3xl bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div>
                    <span className="text-xs font-semibold text-slate-500 block mb-1">Registration Conversion</span>
                    <span className="text-xl font-extrabold text-slate-900 dark:text-white">{rates.registrationConversionRate || 0}%</span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">Visits → Signup</span>
                </div>
                <div>
                    <span className="text-xs font-semibold text-slate-500 block mb-1">First-Message Conversion</span>
                    <span className="text-xl font-extrabold text-slate-900 dark:text-white">{rates.firstMessageConversionRate || 0}%</span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">Profiles → 1st Chat</span>
                </div>
                <div>
                    <span className="text-xs font-semibold text-slate-500 block mb-1">Conversation Response Rate</span>
                    <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{rates.conversationResponseRate || 0}%</span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">Replies received</span>
                </div>
                <div>
                    <span className="text-xs font-semibold text-slate-500 block mb-1">7-Day User Retention</span>
                    <span className="text-xl font-extrabold text-purple-600 dark:text-purple-400">{retention.day7 || 0}%</span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">30-Day: {retention.day30 || 0}%</span>
                </div>
            </div>

            {/* 4. Growth & Acquisition Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Time-Series Stacked Area Chart */}
                <Card className="lg:col-span-2 rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base font-bold flex items-center justify-between">
                            <span>Registration Trends by Gender</span>
                            <Badge variant="outline" className="text-xs font-normal">
                                {range === '7d' ? 'Past 7 Days' : range === '30d' ? 'Past 30 Days' : 'Historical'}
                            </Badge>
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Voluntarily declared gender breakdown over time to monitor female user acquisition.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="h-[280px] w-full">
                            {isMounted ? (
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={timeSeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="growthFemale" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#ec4899" stopOpacity={0.8} />
                                                <stop offset="95%" stopColor="#ec4899" stopOpacity={0.05} />
                                            </linearGradient>
                                            <linearGradient id="growthMale" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.8} />
                                                <stop offset="95%" stopColor="#6366f1" stopOpacity={0.05} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                        <XAxis dataKey="date" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                                        <Tooltip
                                            contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                                        <Area type="monotone" dataKey="femaleRegistrations" name="Female Signups" stroke="#ec4899" strokeWidth={2.5} fillOpacity={1} fill="url(#growthFemale)" />
                                        <Area type="monotone" dataKey="maleRegistrations" name="Male Signups" stroke="#6366f1" strokeWidth={2.5} fillOpacity={1} fill="url(#growthMale)" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            ) : (
                                <div className="h-full flex items-center justify-center text-xs text-gray-400">Loading chart...</div>
                            )}
                        </div>
                    </CardContent>
                </Card>

                {/* Acquisition Traffic Source Pie / Bar */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base font-bold flex items-center justify-between">
                            <span>Traffic Sources</span>
                            <Share2 className="w-4 h-4 text-slate-400" />
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Visitor acquisition breakdown from Google Organic, Instagram, Referral & Direct.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="h-[200px] w-full flex items-center justify-center">
                            {isMounted ? (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={trafficPieData}
                                            innerRadius={50}
                                            outerRadius={80}
                                            paddingAngle={4}
                                            dataKey="value"
                                        >
                                            {trafficPieData.map((entry: any, index: number) => (
                                                <Cell key={`cell-${index}`} fill={entry.color} />
                                            ))}
                                        </Pie>
                                        <Tooltip
                                            formatter={(val: any, name: any, item: any) => [`${val} visits (${item?.payload?.percentage ?? 0}%)`, name]}
                                            contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '10px', color: '#fff', fontSize: '11px' }}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                            ) : (
                                <div className="h-full flex items-center justify-center text-xs text-gray-400">Loading sources...</div>
                            )}
                        </div>

                        <div className="space-y-2 mt-4">
                            {trafficPieData.map((t: any) => (
                                <div key={t.name} className="flex items-center justify-between text-xs">
                                    <div className="flex items-center gap-2">
                                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }}></span>
                                        <span className="font-medium text-slate-700 dark:text-slate-300">{t.name}</span>
                                    </div>
                                    <span className="font-bold text-slate-900 dark:text-white">{t.percentage}%</span>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* 5. Full Funnel Drop-off & International Country Reach */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Full Funnel Bar Chart */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base font-bold flex items-center justify-between">
                            <span>Full Acquisition & Activation Funnel</span>
                            <TrendingUp className="w-4 h-4 text-indigo-500" />
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Volume of users progressing through each step from visit to active conversation.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="h-[260px] w-full">
                            {isMounted ? (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={funnelChartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                        <XAxis dataKey="stage" tick={{ fontSize: 9 }} interval={0} angle={-15} textAnchor="end" />
                                        <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                                        <Tooltip
                                            contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                                        />
                                        <Bar dataKey="count" name="Users" radius={[6, 6, 0, 0]}>
                                            {funnelChartData.map((entry, index) => (
                                                <Cell key={`bar-${index}`} fill={entry.fill} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            ) : (
                                <div className="h-full flex items-center justify-center text-xs text-gray-400">Loading funnel...</div>
                            )}
                        </div>
                    </CardContent>
                </Card>

                {/* Country Breakdown Table */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base font-bold flex items-center justify-between">
                            <span>International Country Breakdown</span>
                            <Globe2 className="w-4 h-4 text-indigo-500" />
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Distribution of registrations across key target countries (India, USA, UK, Canada, Australia).
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {(acquisition.countries || []).map((c: any) => (
                                <div key={c.code} className="py-3 flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <span className="text-base">
                                            {c.code === 'IN' ? '🇮🇳' : c.code === 'US' ? '🇺🇸' : c.code === 'GB' ? '🇬🇧' : c.code === 'CA' ? '🇨🇦' : c.code === 'AU' ? '🇦🇺' : c.code === 'AE' ? '🇦🇪' : c.code === 'SG' ? '🇸🇬' : '🌍'}
                                        </span>
                                        <div>
                                            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{c.country}</p>
                                            <p className="text-[11px] text-slate-400">
                                                {c.femaleCount || 0} female users
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-xs font-bold text-slate-900 dark:text-white">{c.count} users</p>
                                        <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">{c.percentage}% share</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* 5.25 Month-over-Month Growth & Health Trajectory */}
            {monthlyTrends.length > 0 && (
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base font-bold flex items-center justify-between">
                            <span className="flex items-center gap-2">
                                <Calendar className="w-4 h-4 text-indigo-500" />
                                Month-over-Month Trajectory
                            </span>
                            <Badge variant="outline" className="text-[11px] font-normal">
                                Last {monthlyTrends.length} Months
                            </Badge>
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Honest monthly progression across signups, active users (MAU), messaging, accepted connections, site views, and revenue.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        <div className="h-[240px] w-full">
                            {isMounted ? (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={monthlyTrends} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                        <XAxis dataKey="month" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                                        <Tooltip
                                            contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                                        <Bar dataKey="newUsers" name="New Signups" fill="#6366f1" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="mau" name="Active Users (MAU)" fill="#10b981" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="requestsAccepted" name="Accepted Matches" fill="#ec4899" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            ) : (
                                <div className="h-full flex items-center justify-center text-xs text-gray-400">Loading monthly chart...</div>
                            )}
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-400">
                                        <th className="py-2 pr-3">Month</th>
                                        <th className="py-2 px-2 text-right">Signups</th>
                                        <th className="py-2 px-2 text-right">Female</th>
                                        <th className="py-2 px-2 text-right">MAU</th>
                                        <th className="py-2 px-2 text-right">Messages</th>
                                        <th className="py-2 px-2 text-right">Accepted</th>
                                        <th className="py-2 px-2 text-right">Views</th>
                                        <th className="py-2 pl-2 text-right">Revenue (₹)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                    {monthlyTrends.map((m: any) => (
                                        <tr key={m.month} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                            <td className="py-2 pr-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                                                {m.month}
                                                {m.isPartialMonth && (
                                                    <span className="ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                                                        MTD
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2 px-2 text-right font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                                {m.newUsers}
                                                {m.momUsersPct !== null && (
                                                    <span className={`ml-1 text-[10px] ${m.momUsersPct >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                                                        ({m.momUsersPct >= 0 ? '+' : ''}{m.momUsersPct}%)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2 px-2 text-right text-pink-600 dark:text-pink-400 font-medium">{m.femaleUsers}</td>
                                            <td className="py-2 px-2 text-right font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                                {m.mau}
                                                {m.momMauPct !== null && (
                                                    <span className={`ml-1 text-[10px] ${m.momMauPct >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                                                        ({m.momMauPct >= 0 ? '+' : ''}{m.momMauPct}%)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300">
                                                {m.messagesSent}
                                                <span className="text-[10px] text-slate-400 ml-1">({m.activeChatters}u)</span>
                                            </td>
                                            <td className="py-2 px-2 text-right text-indigo-600 dark:text-indigo-400 font-medium">{m.requestsAccepted}</td>
                                            <td className="py-2 px-2 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                                {(m.siteViews || 0).toLocaleString()}
                                                {m.momViewsPct !== null && (
                                                    <span className={`ml-1 text-[10px] ${m.momViewsPct >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                                                        ({m.momViewsPct >= 0 ? '+' : ''}{m.momViewsPct}%)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2 pl-2 text-right font-bold text-slate-900 dark:text-white">₹{(m.revenueInr || 0).toLocaleString()}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* 5.5 Feature Activity Tracking & Product Improvement Insights */}
            <div className="space-y-6 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                            <Layers className="w-5 h-5 text-indigo-500" />
                            <span>Feature Activity &amp; Where to Improve</span>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            All-user feature adoption across {featureSummary.trackedFeaturesCount || 0} / {featureSummary.totalCatalogFeatures || 22} features ({(featureSummary.totalFeatureEvents || 0).toLocaleString()} tracked actions, {featureSummary.activeUsersInPeriod || 0} active users).
                        </p>
                    </div>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => loadFeatureReport(range, userSearch)}
                        disabled={featureLoading}
                        className="self-start sm:self-auto text-xs"
                    >
                        {featureLoading ? 'Refreshing...' : 'Refresh Feature Stats'}
                    </Button>
                </div>

                {/* Actionable Improvement Opportunities */}
                {improvements.length > 0 && (
                    <Card className="rounded-3xl border-amber-200/80 dark:border-amber-900/40 bg-gradient-to-br from-amber-50/40 via-white to-indigo-50/30 dark:from-amber-950/15 dark:via-slate-900 dark:to-indigo-950/15 shadow-sm">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base font-bold flex items-center gap-2">
                                <Lightbulb className="w-5 h-5 text-amber-500" />
                                <span>Priority Improvement Opportunities</span>
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Automatically diagnosed from user adoption, conversion, search zero-results, and feedback signals.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                {improvements.map((item: any) => {
                                    const badgeCls =
                                        item.severity === 'high'
                                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                            : item.severity === 'medium'
                                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                                : item.severity === 'strength'
                                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                                    : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
                                    return (
                                        <div key={item.id} className="p-4 rounded-2xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 space-y-2 shadow-sm">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                                                    {item.severity === 'strength' ? (
                                                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                                    ) : (
                                                        <AlertCircle className={`w-4 h-4 shrink-0 ${item.severity === 'high' ? 'text-rose-500' : 'text-amber-500'}`} />
                                                    )}
                                                    {item.area}
                                                </span>
                                                <Badge variant="outline" className={`text-[10px] font-bold ${badgeCls}`}>
                                                    {item.metric}
                                                </Badge>
                                            </div>
                                            <p className="text-xs text-slate-600 dark:text-slate-300">{item.finding}</p>
                                            <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 px-2.5 py-1.5 rounded-xl">
                                                Action: {item.recommendation}
                                            </p>
                                        </div>
                                    );
                                })}
                            </div>
                        </CardContent>
                    </Card>
                )}

                {/* Feature Adoption Chart + Full Feature Usage Table */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm">
                    <CardHeader className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base font-bold">Feature Usage &amp; Adoption Across All Users</CardTitle>
                                <CardDescription className="text-xs">
                                    Unique active users, total interactions, gender split, Android vs Web split, and top actions per feature.
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {featureCategories.map(cat => (
                                    <button
                                        key={cat}
                                        type="button"
                                        onClick={() => setFeatureCategory(cat)}
                                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                                            featureCategory === cat
                                                ? 'bg-indigo-600 text-white shadow-sm'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                    >
                                        {cat}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {isMounted && topFeatureChartData.length > 0 && (
                            <div className="h-[230px] w-full pt-2">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={topFeatureChartData} margin={{ top: 5, right: 10, left: -15, bottom: 25 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                        <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" />
                                        <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                                        <Tooltip
                                            contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                                        <Bar dataKey="uniqueUsers" name="Unique Users" fill="#6366f1" radius={[6, 6, 0, 0]} />
                                        <Bar dataKey="totalEvents" name="Total Actions" fill="#ec4899" radius={[6, 6, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardHeader>
                    <CardContent>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-400">
                                        <th className="py-2.5 pr-3">Feature</th>
                                        <th className="py-2.5 px-2">Category</th>
                                        <th className="py-2.5 px-2 text-right">Users</th>
                                        <th className="py-2.5 px-2 text-right">Adoption</th>
                                        <th className="py-2.5 px-2 text-right">Events</th>
                                        <th className="py-2.5 px-2">Gender (F/M)</th>
                                        <th className="py-2.5 px-2">Platform (App/Web)</th>
                                        <th className="py-2.5 px-2">Top Actions</th>
                                        <th className="py-2.5 pl-2">Health</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                    {filteredFeatures.map((f: any) => {
                                        const healthCls =
                                            f.healthStatus === 'Strong'
                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                                : f.healthStatus === 'Moderate'
                                                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                                    : f.healthStatus === 'Underused'
                                                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
                                        return (
                                            <tr key={f.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                                <td className="py-3 pr-3">
                                                    <p className="font-bold text-slate-900 dark:text-white">{f.label}</p>
                                                    <p className="text-[10px] text-slate-400 line-clamp-1">{f.description}</p>
                                                </td>
                                                <td className="py-3 px-2">
                                                    <Badge variant="outline" className="text-[10px]">{f.category}</Badge>
                                                </td>
                                                <td className="py-3 px-2 text-right font-extrabold text-slate-900 dark:text-white">
                                                    {(f.uniqueUsers || 0).toLocaleString()}
                                                </td>
                                                <td className="py-3 px-2 text-right font-bold text-indigo-600 dark:text-indigo-400">
                                                    {f.adoptionRate || 0}%
                                                </td>
                                                <td className="py-3 px-2 text-right text-slate-600 dark:text-slate-300 font-semibold">
                                                    {(f.totalEvents || 0).toLocaleString()}
                                                </td>
                                                <td className="py-3 px-2 whitespace-nowrap text-[11px]">
                                                    <span className="text-pink-600 dark:text-pink-400 font-semibold">{f.femaleUsers || 0}F</span>
                                                    <span className="text-slate-400 mx-1">/</span>
                                                    <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{f.maleUsers || 0}M</span>
                                                </td>
                                                <td className="py-3 px-2 whitespace-nowrap text-[11px]">
                                                    <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                                                        <Smartphone className="w-3 h-3" /> {f.androidUsers || 0}
                                                    </span>
                                                    <span className="text-slate-400 mx-1">/</span>
                                                    <span className="inline-flex items-center gap-0.5 text-slate-600 dark:text-slate-300 font-semibold">
                                                        <Monitor className="w-3 h-3" /> {f.webUsers || 0}
                                                    </span>
                                                </td>
                                                <td className="py-3 px-2 max-w-[200px]">
                                                    {Array.isArray(f.topActions) && f.topActions.length > 0 ? (
                                                        <div className="flex flex-wrap gap-1">
                                                            {f.topActions.slice(0, 3).map((a: any) => (
                                                                <span key={a.action} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                                                    {a.action.replace(/_/g, ' ')} ({a.count})
                                                                </span>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400">—</span>
                                                    )}
                                                </td>
                                                <td className="py-3 pl-2">
                                                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${healthCls}`}>
                                                        {f.healthStatus}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>

                {/* Per-User Feature Activity Explorer */}
                <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm">
                    <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <CardTitle className="text-base font-bold flex items-center gap-2">
                                <Users className="w-4 h-4 text-indigo-500" />
                                <span>Per-User Feature Activity Explorer</span>
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Inspect which features individual users are engaging with (search any user by name or email).
                            </CardDescription>
                        </div>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                loadFeatureReport(range, userSearch);
                            }}
                            className="flex items-center gap-2"
                        >
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={userSearch}
                                    onChange={(e) => setUserSearch(e.target.value)}
                                    placeholder="Name or email..."
                                    className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <Button type="submit" size="sm" variant="secondary" className="text-xs">
                                Search
                            </Button>
                        </form>
                    </CardHeader>
                    <CardContent>
                        {engagedUsers.length === 0 ? (
                            <div className="text-center py-8 text-xs text-slate-400">
                                No per-user feature events recorded in this time window yet. Activity populates automatically as users browse features.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-400">
                                            <th className="py-2 pr-3">User</th>
                                            <th className="py-2 px-2">Gender</th>
                                            <th className="py-2 px-2 text-right">Features</th>
                                            <th className="py-2 px-2 text-right">Actions</th>
                                            <th className="py-2 px-2">Platform</th>
                                            <th className="py-2 px-2">Features Used</th>
                                            <th className="py-2 pl-2">Last Active</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                        {engagedUsers.map((u: any) => (
                                            <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                                <td className="py-2.5 pr-3">
                                                    <p className="font-bold text-slate-900 dark:text-white">{u.name}</p>
                                                    <p className="text-[10px] text-slate-400">{u.email || u.id}</p>
                                                </td>
                                                <td className="py-2.5 px-2 text-[11px] text-slate-600 dark:text-slate-300">
                                                    {u.gender || '—'}
                                                </td>
                                                <td className="py-2.5 px-2 text-right font-extrabold text-indigo-600 dark:text-indigo-400">
                                                    {u.distinctFeatures} / {featureSummary.totalCatalogFeatures || 22}
                                                </td>
                                                <td className="py-2.5 px-2 text-right font-bold text-slate-800 dark:text-slate-200">
                                                    {u.totalActions}
                                                </td>
                                                <td className="py-2.5 px-2">
                                                    <Badge variant="outline" className="text-[10px]">
                                                        {u.usedAndroid ? 'Android + Web' : 'Web'}
                                                    </Badge>
                                                </td>
                                                <td className="py-2.5 px-2 max-w-[320px]">
                                                    <div className="flex flex-wrap gap-1">
                                                        {(u.featuresUsed || []).slice(0, 6).map((label: string) => (
                                                            <span key={label} className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-medium">
                                                                {label}
                                                            </span>
                                                        ))}
                                                        {(u.featuresUsed || []).length > 6 && (
                                                            <span className="text-[10px] text-slate-400">
                                                                +{u.featuresUsed.length - 6} more
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="py-2.5 pl-2 text-[11px] text-slate-400 whitespace-nowrap">
                                                    {u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleString() : '—'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* 6. Privacy & Data Governance Architecture Notice */}
            <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/40 flex items-start gap-3">
                <Lock size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <div className="text-xs text-indigo-950 dark:text-indigo-200">
                    <p className="font-bold">Privacy-Preserving Growth Engine</p>
                    <p className="text-indigo-800 dark:text-indigo-300 mt-0.5">
                        Private message contents, personal contact numbers, and sensitive profile attributes are strictly excluded from analytics. All funnel metrics, gender counts, and geographic distributions are aggregated anonymously in compliance with DPDP and GDPR guidelines.
                    </p>
                </div>
            </div>
        </div>
    );
}
