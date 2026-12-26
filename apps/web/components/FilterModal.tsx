'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
    X,
    SlidersHorizontal,
    ChevronDown,
    ChevronUp,
    Sparkles,
    ShieldCheck,
    RotateCcw,
    MapPin,
    GraduationCap,
    Heart,
    Languages,
    Ruler,
    Leaf
} from 'lucide-react';
import { RELIGION_SYMBOLS } from '@/lib/religionUtils';

interface FilterModalProps {
    isOpen: boolean;
    onClose: () => void;
    onApply: (filters: FilterState) => void;
    initialFilters?: FilterState;
}

export interface FilterState {
    ageRange: [number, number];
    heightRange: [number, number]; // inches
    religions: string[];
    diet: string | null;
    smoking: string | null;
    drinking: string | null;
    education: string[];
    maritalStatus: string[];
    motherTongue: string[];
    location: string;
    country?: string;
    minIncome: number | null;
    caste: string;
    verifiedOnly?: boolean;
}

export const GLOBAL_COUNTRIES = [
    'India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'United Arab Emirates',
    'Germany', 'Singapore', 'France', 'Netherlands', 'Ireland', 'Saudi Arabia', 'Qatar',
    'Malaysia', 'New Zealand', 'Japan', 'South Korea', 'Spain', 'Italy', 'Switzerland',
    'South Africa', 'Brazil', 'Philippines', 'Indonesia', 'Vietnam', 'Nepal', 'Sri Lanka'
];

const RELIGIONS = ['Hindu', 'Muslim', 'Christian', 'Sikh', 'Jain', 'Buddhist', 'Jewish', 'Parsi', 'Spiritual / Agnostic', 'Other'];
const MOTHER_TONGUES = [
    'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi', 'Urdu', 'English',
    'Odia', 'Assamese', 'Nepali', 'Sindhi', 'Konkani', 'Spanish', 'French', 'German', 'Arabic', 'Portuguese',
    'Italian', 'Russian', 'Japanese', 'Mandarin Chinese', 'Irish', 'Dutch', 'Korean', 'Turkish', 'Polish', 'Tagalog', 'Vietnamese', 'Indonesian', 'Persian', 'Other'
];
const DIETS = ['Vegetarian', 'Non-Vegetarian', 'Eggetarian', 'Vegan'];
const EDUCATION = ['High School', "Bachelor's", "Master's", 'PhD', 'Professional Degree'];
const MARITAL_STATUS = ['Single', 'Divorced', 'Widowed', 'Awaiting Divorce', 'Married'];

export const DEFAULT_FILTERS: FilterState = {
    ageRange: [18, 55],
    heightRange: [54, 78], // 4'6" to 6'6"
    religions: [],
    diet: null,
    smoking: null,
    drinking: null,
    education: [],
    maritalStatus: [],
    motherTongue: [],
    location: '',
    country: '',
    minIncome: null,
    caste: '',
    verifiedOnly: false,
};

export function hasCustomFilterState(f?: FilterState | null): boolean {
    if (!f) return false;
    return Boolean(
        f.verifiedOnly ||
        (Array.isArray(f.ageRange) && (f.ageRange[0] > DEFAULT_FILTERS.ageRange[0] || f.ageRange[1] < DEFAULT_FILTERS.ageRange[1])) ||
        (Array.isArray(f.heightRange) && (f.heightRange[0] > DEFAULT_FILTERS.heightRange[0] || f.heightRange[1] < DEFAULT_FILTERS.heightRange[1])) ||
        (Array.isArray(f.religions) && f.religions.length > 0) ||
        f.diet ||
        f.smoking ||
        f.drinking ||
        (Array.isArray(f.education) && f.education.length > 0) ||
        (Array.isArray(f.maritalStatus) && f.maritalStatus.length > 0) ||
        (Array.isArray(f.motherTongue) && f.motherTongue.length > 0) ||
        String(f.location || '').trim() ||
        String(f.country || '').trim() ||
        f.minIncome ||
        String(f.caste || '').trim()
    );
}

export function countActiveFilters(f?: FilterState | null): number {
    if (!f) return 0;
    let count = 0;
    if (f.verifiedOnly) count += 1;
    if (Array.isArray(f.ageRange) && (f.ageRange[0] > DEFAULT_FILTERS.ageRange[0] || f.ageRange[1] < DEFAULT_FILTERS.ageRange[1])) count += 1;
    if (Array.isArray(f.heightRange) && (f.heightRange[0] > DEFAULT_FILTERS.heightRange[0] || f.heightRange[1] < DEFAULT_FILTERS.heightRange[1])) count += 1;
    if (Array.isArray(f.religions) && f.religions.length > 0) count += 1;
    if (f.diet) count += 1;
    if (f.smoking) count += 1;
    if (f.drinking) count += 1;
    if (Array.isArray(f.education) && f.education.length > 0) count += 1;
    if (Array.isArray(f.maritalStatus) && f.maritalStatus.length > 0) count += 1;
    if (Array.isArray(f.motherTongue) && f.motherTongue.length > 0) count += 1;
    if (String(f.location || '').trim()) count += 1;
    if (String(f.country || '').trim()) count += 1;
    if (f.minIncome) count += 1;
    if (String(f.caste || '').trim()) count += 1;
    return count;
}

interface FilterSectionProps {
    id: string;
    title: string;
    icon?: React.ReactNode;
    badge?: string | null;
    isOpen: boolean;
    onToggle: (id: string) => void;
    children: React.ReactNode;
}

// Defined at module scope so typing into inner inputs never remounts and drops mobile keyboard focus
function FilterSection({ id, title, icon, badge, isOpen, onToggle, children }: FilterSectionProps) {
    return (
        <div className="border-b border-gray-100 dark:border-slate-800/80 last:border-b-0">
            <button
                type="button"
                onClick={() => onToggle(id)}
                className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-gray-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer touch-manipulation"
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    {icon && (
                        <span className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                            {icon}
                        </span>
                    )}
                    <span className="font-bold text-sm text-gray-900 dark:text-slate-100 truncate">{title}</span>
                    {badge && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                            {badge}
                        </span>
                    )}
                </div>
                <span className="text-gray-400 dark:text-slate-400 shrink-0 ml-2">
                    {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
            </button>
            {isOpen && (
                <div className="px-4 pb-4 pt-1">
                    {children}
                </div>
            )}
        </div>
    );
}

const formatHeight = (inches: number) => {
    const feet = Math.floor(inches / 12);
    const remainingInches = inches % 12;
    return `${feet}'${remainingInches}"`;
};

export default function FilterModal({ isOpen, onClose, onApply, initialFilters }: FilterModalProps) {
    const [filters, setFilters] = useState<FilterState>(() =>
        initialFilters ? { ...DEFAULT_FILTERS, ...initialFilters } : DEFAULT_FILTERS
    );
    const [expandedSections, setExpandedSections] = useState<string[]>(['age', 'location', 'education']);

    // Keep modal state synced whenever reopened or when filters are cleared externally
    useEffect(() => {
        if (isOpen) {
            setFilters(initialFilters ? { ...DEFAULT_FILTERS, ...initialFilters } : DEFAULT_FILTERS);
        }
    }, [isOpen, initialFilters]);

    const activeCount = useMemo(() => countActiveFilters(filters), [filters]);

    const toggleSection = (section: string) => {
        setExpandedSections(prev =>
            prev.includes(section)
                ? prev.filter(s => s !== section)
                : [...prev, section]
        );
    };

    const toggleArrayFilter = (key: 'religions' | 'education' | 'maritalStatus' | 'motherTongue', value: string) => {
        setFilters(prev => {
            const current = prev[key] || [];
            const exists = current.includes(value);
            return {
                ...prev,
                [key]: exists ? current.filter(v => v !== value) : [...current, value]
            };
        });
    };

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    const handleReset = () => {
        setFilters(DEFAULT_FILTERS);
    };

    const handleApply = () => {
        onApply(filters);
        onClose();
    };

    const ageIsCustom = filters.ageRange[0] > DEFAULT_FILTERS.ageRange[0] || filters.ageRange[1] < DEFAULT_FILTERS.ageRange[1];
    const heightIsCustom = filters.heightRange[0] > DEFAULT_FILTERS.heightRange[0] || filters.heightRange[1] < DEFAULT_FILTERS.heightRange[1];

    return (
        <div
            className={`fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-4 transition-all duration-300 ${
                isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
        >
            {/* Backdrop */}
            <div
                className={`absolute inset-0 bg-black/70 backdrop-blur-md transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0'}`}
                onClick={onClose}
            />

            {/* Bottom Sheet on Mobile, Centered Card on Desktop */}
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Smart Filters"
                className={`relative z-10 w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-gray-200/80 dark:border-slate-800 rounded-t-[28px] sm:rounded-3xl shadow-2xl flex flex-col max-h-[90dvh] sm:max-h-[86vh] overflow-hidden transition-all duration-300 ${
                    isOpen ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-8 sm:scale-95 opacity-0'
                }`}
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="relative bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 px-5 pt-3 pb-4 sm:py-4 text-white shrink-0">
                    {/* Mobile sheet drag bar */}
                    <div className="sm:hidden w-10 h-1 rounded-full bg-white/40 mx-auto mb-3" />
                    <div className="absolute -top-6 -right-6 w-28 h-28 bg-white/10 rounded-full pointer-events-none" />

                    <div className="flex justify-between items-center relative z-10 gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 sm:w-11 sm:h-11 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center shadow-inner shrink-0">
                                <SlidersHorizontal size={20} className="text-white" />
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <h3 className="font-black text-base sm:text-lg leading-tight truncate">Smart Filters</h3>
                                    {activeCount > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-white/25 text-white text-[10px] font-black shrink-0">
                                            {activeCount} active
                                        </span>
                                    )}
                                </div>
                                <p className="text-white/80 text-[11px] font-medium truncate">
                                    Filter verified members across the full community
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close smart filters"
                            className="p-2 hover:bg-white/20 rounded-xl transition-colors active:scale-95 cursor-pointer shrink-0"
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* One-Tap Quick Smart Filter Presets */}
                <div className="px-4 py-2.5 bg-gray-50/90 dark:bg-slate-950/70 border-b border-gray-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                    <button
                        type="button"
                        onClick={() => setFilters(prev => ({ ...prev, verifiedOnly: !prev.verifiedOnly }))}
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer active:scale-95 ${
                            filters.verifiedOnly
                                ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700'
                        }`}
                    >
                        <ShieldCheck size={13} />
                        <span>Selfie Verified</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilters(prev => ({ ...prev, diet: prev.diet === 'Vegetarian' ? null : 'Vegetarian' }))}
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
                            filters.diet === 'Vegetarian'
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700'
                        }`}
                    >
                        🥗 Vegetarian
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilters(prev => ({ ...prev, smoking: prev.smoking === 'No' ? null : 'No' }))}
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
                            filters.smoking === 'No'
                                ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700'
                        }`}
                    >
                        🚭 Non-Smoker
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilters(prev => ({ ...prev, drinking: prev.drinking === 'No' ? null : 'No' }))}
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
                            filters.drinking === 'No'
                                ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700'
                        }`}
                    >
                        🧃 Non-Drinker
                    </button>
                    <button
                        type="button"
                        onClick={() => toggleArrayFilter('maritalStatus', 'Single')}
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
                            filters.maritalStatus.includes('Single')
                                ? 'bg-purple-600 text-white border-purple-500 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700'
                        }`}
                    >
                        💍 Never Married
                    </button>
                </div>

                {/* Scrollable Filter Sections */}
                <div className="flex-1 overflow-y-auto overscroll-contain">
                    {/* Selfie Verification Card */}
                    <div className="px-4 py-3.5 border-b border-gray-100 dark:border-slate-800 bg-blue-50/50 dark:bg-blue-950/20">
                        <label className="flex items-center justify-between gap-3 cursor-pointer">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                                    <ShieldCheck size={18} />
                                </div>
                                <div>
                                    <div className="text-sm font-bold text-gray-900 dark:text-slate-100">Selfie-Verified Profiles Only</div>
                                    <div className="text-[11px] text-gray-500 dark:text-slate-400">Show only members who passed live selfie review</div>
                                </div>
                            </div>
                            <input
                                type="checkbox"
                                checked={Boolean(filters.verifiedOnly)}
                                onChange={(e) => setFilters(prev => ({ ...prev, verifiedOnly: e.target.checked }))}
                                className="h-5 w-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                        </label>
                    </div>

                    {/* Age Range */}
                    <FilterSection
                        id="age"
                        title="Age Range"
                        badge={ageIsCustom ? `${filters.ageRange[0]}–${filters.ageRange[1]} yrs` : null}
                        isOpen={expandedSections.includes('age')}
                        onToggle={toggleSection}
                    >
                        <div className="space-y-3.5">
                            <div className="flex flex-wrap gap-1.5">
                                {([
                                    [21, 26],
                                    [24, 30],
                                    [27, 34],
                                    [30, 40],
                                ] as [number, number][]).map(([minA, maxA]) => {
                                    const active = filters.ageRange[0] === minA && filters.ageRange[1] === maxA;
                                    return (
                                        <button
                                            key={`${minA}-${maxA}`}
                                            type="button"
                                            onClick={() => setFilters(prev => ({ ...prev, ageRange: [minA, maxA] }))}
                                            className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                                active
                                                    ? 'bg-indigo-600 text-white border-indigo-500'
                                                    : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-transparent hover:bg-gray-200 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {minA}–{maxA} yrs
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="flex-1">
                                    <label className="text-xs text-gray-500 dark:text-slate-400 mb-1 block font-semibold">Min Age</label>
                                    <select
                                        value={filters.ageRange[0]}
                                        onChange={e => {
                                            const val = parseInt(e.target.value);
                                            setFilters(prev => ({ ...prev, ageRange: [val, Math.max(val, prev.ageRange[1])] }));
                                        }}
                                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white text-sm"
                                    >
                                        {Array.from({ length: 43 }, (_, i) => 18 + i).map(age => (
                                            <option key={age} value={age}>{age} yrs</option>
                                        ))}
                                    </select>
                                </div>
                                <span className="text-gray-400 dark:text-slate-500 font-bold pt-5">—</span>
                                <div className="flex-1">
                                    <label className="text-xs text-gray-500 dark:text-slate-400 mb-1 block font-semibold">Max Age</label>
                                    <select
                                        value={filters.ageRange[1]}
                                        onChange={e => {
                                            const val = parseInt(e.target.value);
                                            setFilters(prev => ({ ...prev, ageRange: [Math.min(prev.ageRange[0], val), val] }));
                                        }}
                                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white text-sm"
                                    >
                                        {Array.from({ length: 43 }, (_, i) => 18 + i).map(age => (
                                            <option key={age} value={age}>{age} yrs</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            <div className="relative h-2 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div
                                    className="absolute h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full shadow-sm"
                                    style={{
                                        left: `${((filters.ageRange[0] - 18) / 42) * 100}%`,
                                        width: `${Math.max(4, ((filters.ageRange[1] - filters.ageRange[0]) / 42) * 100)}%`
                                    }}
                                />
                            </div>
                        </div>
                    </FilterSection>

                    {/* Country, City & Income */}
                    <FilterSection
                        id="location"
                        title="Country, City & Income"
                        icon={<MapPin size={14} />}
                        badge={filters.country || filters.location || (filters.minIncome ? `${filters.minIncome}+ LPA` : null)}
                        isOpen={expandedSections.includes('location')}
                        onToggle={toggleSection}
                    >
                        <div className="space-y-3.5">
                            <div>
                                <label className="text-xs text-gray-500 dark:text-slate-400 mb-1 block font-semibold">Preferred Country</label>
                                <select
                                    value={filters.country || ''}
                                    onChange={e => setFilters(prev => ({ ...prev, country: e.target.value }))}
                                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none text-sm font-medium"
                                >
                                    <option value="">All Countries (Global)</option>
                                    {GLOBAL_COUNTRIES.map(c => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs text-gray-500 dark:text-slate-400 mb-1 block font-semibold">Preferred City / State</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Hyderabad, Mumbai, London, New York"
                                    value={filters.location || ''}
                                    onChange={e => setFilters(prev => ({ ...prev, location: e.target.value }))}
                                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
                                />
                            </div>
                            <div>
                                <label className="text-xs text-gray-500 dark:text-slate-400 mb-1.5 block font-semibold">Min Annual Income (LPA / $K equiv.)</label>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {[5, 10, 15, 25].map(val => (
                                        <button
                                            key={val}
                                            type="button"
                                            onClick={() => setFilters(prev => ({ ...prev, minIncome: prev.minIncome === val ? null : val }))}
                                            className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                                filters.minIncome === val
                                                    ? 'bg-indigo-600 text-white border-indigo-500'
                                                    : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-transparent hover:bg-gray-200 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {val}+ LPA
                                        </button>
                                    ))}
                                </div>
                                <input
                                    type="number"
                                    placeholder="Or enter exact number (e.g. 12)"
                                    value={filters.minIncome || ''}
                                    onChange={e => setFilters(prev => ({ ...prev, minIncome: e.target.value ? parseFloat(e.target.value) : null }))}
                                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
                                />
                            </div>
                        </div>
                    </FilterSection>

                    {/* Education */}
                    <FilterSection
                        id="education"
                        title="Education Level"
                        icon={<GraduationCap size={14} />}
                        badge={filters.education.length > 0 ? `${filters.education.length} selected` : null}
                        isOpen={expandedSections.includes('education')}
                        onToggle={toggleSection}
                    >
                        <div className="flex flex-wrap gap-2">
                            {EDUCATION.map(edu => (
                                <button
                                    key={edu}
                                    type="button"
                                    onClick={() => toggleArrayFilter('education', edu)}
                                    className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                                        filters.education.includes(edu)
                                            ? 'bg-indigo-600 text-white shadow-sm'
                                            : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                                    }`}
                                >
                                    {edu}
                                </button>
                            ))}
                        </div>
                    </FilterSection>

                    {/* Faith & Cultural Background */}
                    <FilterSection
                        id="religion"
                        title="Faith & Cultural Background"
                        icon={<Heart size={14} />}
                        badge={filters.religions.length > 0 ? `${filters.religions.length} selected` : (filters.caste ? filters.caste : null)}
                        isOpen={expandedSections.includes('religion')}
                        onToggle={toggleSection}
                    >
                        <div className="space-y-3.5">
                            <div className="flex flex-wrap gap-2">
                                {RELIGIONS.map(religion => (
                                    <button
                                        key={religion}
                                        type="button"
                                        onClick={() => toggleArrayFilter('religions', religion)}
                                        className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                                            filters.religions.includes(religion)
                                                ? 'bg-indigo-600 text-white shadow-sm'
                                                : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                                        }`}
                                    >
                                        {RELIGION_SYMBOLS[religion] || ''} {religion}
                                    </button>
                                ))}
                            </div>
                            <div>
                                <label className="text-xs text-gray-500 dark:text-slate-400 mb-1 block font-semibold">Community / Ethnicity / Caste (Optional)</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Reddy, Brahmin, Tamil, Irish, Arab"
                                    value={filters.caste || ''}
                                    onChange={e => setFilters(prev => ({ ...prev, caste: e.target.value }))}
                                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
                                />
                            </div>
                        </div>
                    </FilterSection>

                    {/* Mother Tongue */}
                    <FilterSection
                        id="language"
                        title="Mother Tongue / Language"
                        icon={<Languages size={14} />}
                        badge={filters.motherTongue.length > 0 ? `${filters.motherTongue.length} selected` : null}
                        isOpen={expandedSections.includes('language')}
                        onToggle={toggleSection}
                    >
                        <div className="flex flex-wrap gap-2">
                            {MOTHER_TONGUES.map(lang => (
                                <button
                                    key={lang}
                                    type="button"
                                    onClick={() => toggleArrayFilter('motherTongue', lang)}
                                    className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                                        filters.motherTongue.includes(lang)
                                            ? 'bg-indigo-600 text-white shadow-sm'
                                            : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                                    }`}
                                >
                                    {lang}
                                </button>
                            ))}
                        </div>
                    </FilterSection>

                    {/* Height Range */}
                    <FilterSection
                        id="height"
                        title="Height Range"
                        icon={<Ruler size={14} />}
                        badge={heightIsCustom ? `${formatHeight(filters.heightRange[0])}–${formatHeight(filters.heightRange[1])}` : null}
                        isOpen={expandedSections.includes('height')}
                        onToggle={toggleSection}
                    >
                        <div className="space-y-3.5">
                            <div className="flex flex-wrap gap-1.5">
                                {([
                                    { label: "5'0\"+", range: [60, 78] as [number, number] },
                                    { label: "5'4\"+", range: [64, 78] as [number, number] },
                                    { label: "5'8\"+", range: [68, 78] as [number, number] },
                                    { label: 'Any Height', range: DEFAULT_FILTERS.heightRange },
                                ]).map(preset => {
                                    const active = filters.heightRange[0] === preset.range[0] && filters.heightRange[1] === preset.range[1];
                                    return (
                                        <button
                                            key={preset.label}
                                            type="button"
                                            onClick={() => setFilters(prev => ({ ...prev, heightRange: preset.range }))}
                                            className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                                active
                                                    ? 'bg-indigo-600 text-white border-indigo-500'
                                                    : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-transparent hover:bg-gray-200 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {preset.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="flex-1">
                                    <label className="text-xs text-gray-500 dark:text-slate-400 mb-1 block font-semibold">Min Height</label>
                                    <select
                                        value={filters.heightRange[0]}
                                        onChange={e => {
                                            const val = parseInt(e.target.value);
                                            setFilters(prev => ({ ...prev, heightRange: [val, Math.max(val + 1, prev.heightRange[1])] }));
                                        }}
                                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white text-sm"
                                    >
                                        {Array.from({ length: 37 }, (_, i) => 48 + i).map(inches => (
                                            <option key={inches} value={inches}>{formatHeight(inches)}</option>
                                        ))}
                                    </select>
                                </div>
                                <span className="text-gray-400 dark:text-slate-500 font-bold pt-5">—</span>
                                <div className="flex-1">
                                    <label className="text-xs text-gray-500 dark:text-slate-400 mb-1 block font-semibold">Max Height</label>
                                    <select
                                        value={filters.heightRange[1]}
                                        onChange={e => {
                                            const val = parseInt(e.target.value);
                                            setFilters(prev => ({ ...prev, heightRange: [Math.min(prev.heightRange[0], val - 1), val] }));
                                        }}
                                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-white text-sm"
                                    >
                                        {Array.from({ length: 37 }, (_, i) => 48 + i).map(inches => (
                                            <option key={inches} value={inches}>{formatHeight(inches)}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    </FilterSection>

                    {/* Diet & Lifestyle */}
                    <FilterSection
                        id="lifestyle"
                        title="Diet & Lifestyle Habits"
                        icon={<Leaf size={14} />}
                        badge={[filters.diet, filters.smoking === 'No' ? 'Non-Smoker' : null, filters.drinking === 'No' ? 'Non-Drinker' : null].filter(Boolean)[0] || null}
                        isOpen={expandedSections.includes('lifestyle')}
                        onToggle={toggleSection}
                    >
                        <div className="space-y-4">
                            <div>
                                <p className="text-xs text-gray-500 dark:text-slate-400 mb-2 font-semibold">Diet Preference</p>
                                <div className="flex flex-wrap gap-2">
                                    {DIETS.map(diet => (
                                        <button
                                            key={diet}
                                            type="button"
                                            onClick={() => setFilters(prev => ({ ...prev, diet: prev.diet === diet ? null : diet }))}
                                            className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                                                filters.diet === diet
                                                    ? 'bg-emerald-600 text-white shadow-sm'
                                                    : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {diet}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 dark:text-slate-400 mb-2 font-semibold">Smoking</p>
                                <div className="flex flex-wrap gap-2">
                                    {['No', 'Occasionally', 'Yes'].map(opt => (
                                        <button
                                            key={opt}
                                            type="button"
                                            onClick={() => setFilters(prev => ({ ...prev, smoking: prev.smoking === opt ? null : opt }))}
                                            className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                                                filters.smoking === opt
                                                    ? 'bg-indigo-600 text-white shadow-sm'
                                                    : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {opt}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 dark:text-slate-400 mb-2 font-semibold">Drinking</p>
                                <div className="flex flex-wrap gap-2">
                                    {['No', 'Occasionally', 'Yes'].map(opt => (
                                        <button
                                            key={opt}
                                            type="button"
                                            onClick={() => setFilters(prev => ({ ...prev, drinking: prev.drinking === opt ? null : opt }))}
                                            className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                                                filters.drinking === opt
                                                    ? 'bg-indigo-600 text-white shadow-sm'
                                                    : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {opt}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </FilterSection>

                    {/* Marital Status */}
                    <FilterSection
                        id="marital"
                        title="Marital Status"
                        badge={filters.maritalStatus.length > 0 ? `${filters.maritalStatus.length} selected` : null}
                        isOpen={expandedSections.includes('marital')}
                        onToggle={toggleSection}
                    >
                        <div className="flex flex-wrap gap-2">
                            {MARITAL_STATUS.map(status => (
                                <button
                                    key={status}
                                    type="button"
                                    onClick={() => toggleArrayFilter('maritalStatus', status)}
                                    className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                                        filters.maritalStatus.includes(status)
                                            ? 'bg-indigo-600 text-white shadow-sm'
                                            : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                                    }`}
                                >
                                    {status}
                                </button>
                            ))}
                        </div>
                    </FilterSection>
                </div>

                {/* Sticky Mobile Safe-Area Footer */}
                <div className="px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-gray-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex gap-2.5 shrink-0">
                    <button
                        type="button"
                        onClick={handleReset}
                        className="px-4 py-3 rounded-2xl border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200 font-bold text-sm hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                    >
                        <RotateCcw size={15} />
                        <span>Reset</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleApply}
                        className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 text-white font-black text-sm shadow-lg shadow-indigo-500/25 hover:shadow-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                    >
                        <Sparkles size={16} />
                        <span>Apply {activeCount > 0 ? `${activeCount} ` : ''}Filters</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
