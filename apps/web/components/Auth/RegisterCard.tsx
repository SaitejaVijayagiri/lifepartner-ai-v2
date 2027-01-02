'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Toast';
import { detectVisitorGeo } from '@/lib/geoDetect';

interface RegisterCardProps {
    onRegister: (data: any) => Promise<void>;
    onGoogle: () => Promise<void>;
}

const DIAL_CODE_BY_COUNTRY_CODE: Record<string, string> = {
    IN: '+91',
    US: '+1',
    CA: '+1',
    GB: '+44',
    IE: '+353',
    AU: '+61',
    NZ: '+64',
    AE: '+971',
    QA: '+974',
    SA: '+966',
    DE: '+49',
    FR: '+33',
    NL: '+31',
    ES: '+34',
    IT: '+39',
    JP: '+81',
    KR: '+82',
    SG: '+65',
    MY: '+60',
    PH: '+63',
    BR: '+55',
};

export default function RegisterCard({ onRegister, onGoogle }: RegisterCardProps) {
    const toast = useToast();
    const [method, setMethod] = useState<'mobile' | 'email'>('mobile');
    const [countryCode, setCountryCode] = useState('+91');
    const [isInternationalVisitor, setIsInternationalVisitor] = useState(false);

    useEffect(() => {
        try {
            const geo = detectVisitorGeo();
            const dial = DIAL_CODE_BY_COUNTRY_CODE[geo.countryCode];
            if (dial) {
                setCountryCode(dial);
            }
            if (geo.countryCode && geo.countryCode !== 'IN') {
                setIsInternationalVisitor(true);
            }
        } catch (_) {}
    }, []);
    const [step, setStep] = useState<'details' | 'otp'>('details');
    const [loading, setLoading] = useState(false);

    // Form State
    const [formData, setFormData] = useState({
        fullName: '',
        identifier: '', // email or phone
        password: '',
        otp: ''
    });

    const handleChange = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleContinue = async () => {
        setLoading(true);
        // Simulate OTP Send
        if (step === 'details') {
            if (formData.fullName && formData.identifier && formData.password) {
                setTimeout(() => {
                    setStep('otp');
                    setLoading(false);
                }, 1000);
            } else {
                setLoading(false);
                toast.error("Please fill all fields properly.");
            }
        } else {
            // Verify OTP
            const fullIdentifier = method === 'mobile'
                ? (formData.identifier.startsWith('+') ? formData.identifier : `${countryCode}${formData.identifier.replace(/^0+/, '')}`)
                : formData.identifier;

            await onRegister({
                method,
                ...formData,
                identifier: fullIdentifier
            });
            setLoading(false);
        }
    };

    return (
        <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-100 dark:border-gray-800 overflow-hidden font-sans">
            {/* Header */}
            <div className="bg-gradient-to-r from-indigo-600 to-purple-700 p-6 text-white text-center">
                <h2 className="text-2xl font-bold">Create Account</h2>
                <p className="text-indigo-100 text-sm opacity-90">Join the premium matrimony network</p>
            </div>

            <div className="p-8">
                {/* Tabs */}
                {step === 'details' && (
                    <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-lg mb-6">
                        <button
                            onClick={() => setMethod('mobile')}
                            className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${method === 'mobile' ? 'bg-white dark:bg-gray-900 shadow text-indigo-700 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
                        >
                            Mobile Number
                        </button>
                        <button
                            onClick={() => setMethod('email')}
                            className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${method === 'email' ? 'bg-white dark:bg-gray-900 shadow text-indigo-700 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
                        >
                            Email Address
                        </button>
                    </div>
                )}

                {/* Body */}
                <div className="space-y-5">
                    {step === 'details' ? (
                        <>
                            <div className="space-y-1">
                                <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">Full Name</label>
                                <Input
                                    className="h-11 bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                                    placeholder={isInternationalVisitor ? "e.g. Alex Taylor" : "e.g. Rahul Verma"}
                                    value={formData.fullName}
                                    onChange={(e) => handleChange('fullName', e.target.value)}
                                />
                            </div>

                            {method === 'mobile' ? (
                                <div className="space-y-1">
                                    <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">Mobile Number</label>
                                    <div className="flex">
                                        <select
                                            value={countryCode}
                                            onChange={(e) => setCountryCode(e.target.value)}
                                            className="inline-flex items-center px-2 rounded-l-md border border-r-0 border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-xs font-semibold focus:outline-none cursor-pointer"
                                        >
                                            <option value="+91">+91 (IN)</option>
                                            <option value="+1">+1 (US/CA)</option>
                                            <option value="+44">+44 (UK)</option>
                                            <option value="+353">+353 (IE)</option>
                                            <option value="+61">+61 (AU)</option>
                                            <option value="+971">+971 (UAE)</option>
                                            <option value="+49">+49 (DE)</option>
                                            <option value="+33">+33 (FR)</option>
                                            <option value="+48">+48 (PL)</option>
                                            <option value="+81">+81 (JP)</option>
                                            <option value="+65">+65 (SG)</option>
                                            <option value="+974">+974 (QA)</option>
                                            <option value="+60">+60 (MY)</option>
                                            <option value="+63">+63 (PH)</option>
                                            <option value="+966">+966 (SA)</option>
                                            <option value="+82">+82 (KR)</option>
                                            <option value="+31">+31 (NL)</option>
                                            <option value="+34">+34 (ES)</option>
                                            <option value="+39">+39 (IT)</option>
                                            <option value="+55">+55 (BR)</option>
                                            <option value="+64">+64 (NZ)</option>
                                        </select>
                                        <Input
                                            className="rounded-l-none h-11 bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                                            placeholder="Mobile number"
                                            value={formData.identifier}
                                            onChange={(e) => handleChange('identifier', e.target.value)}
                                        />
                                    </div>
                                    <p className="text-xs text-gray-400">We will send an OTP for verification.</p>
                                </div>
                            ) : (
                                <div className="space-y-1">
                                    <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">Email Address</label>
                                    <Input
                                        className="h-11 bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                                        type="email"
                                        placeholder={isInternationalVisitor ? "alex@example.com" : "rahul@example.com"}
                                        value={formData.identifier}
                                        onChange={(e) => handleChange('identifier', e.target.value)}
                                    />
                                </div>
                            )}

                            <div className="space-y-1">
                                <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">Password</label>
                                <Input
                                    className="h-11 bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                                    type="password"
                                    placeholder="Min 8 characters"
                                    value={formData.password}
                                    onChange={(e) => handleChange('password', e.target.value)}
                                />
                            </div>
                        </>
                    ) : (
                        <div className="text-center py-4 space-y-4">
                            <div className="bg-indigo-50 dark:bg-indigo-950/60 w-16 h-16 rounded-full flex items-center justify-center mx-auto text-2xl">📱</div>
                            <div>
                                <h3 className="text-lg font-bold text-gray-900 dark:text-white">Verify {method === 'mobile' ? 'Mobile' : 'Email'}</h3>
                                <p className="text-sm text-gray-500 dark:text-gray-400">Enter the 4-digit code sent to {formData.identifier}</p>
                            </div>
                            <Input
                                className="text-center text-2xl tracking-[1em] h-14 font-bold uppercase"
                                maxLength={4}
                                placeholder="0000"
                                value={formData.otp}
                                onChange={(e) => handleChange('otp', e.target.value)}
                            />
                            <button onClick={() => setStep('details')} className="text-sm text-indigo-600 hover:underline">Change Number?</button>
                        </div>
                    )}

                    <Button
                        onClick={handleContinue}
                        className="w-full h-12 text-lg bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-500/30 transition-all font-semibold"
                        disabled={loading}
                    >
                        {loading ? 'Processing...' : (step === 'details' ? 'Continue' : 'Verify & Create Account')}
                    </Button>

                    {/* Divider */}
                    {step === 'details' && (
                        <>
                            <div className="relative flex py-2 items-center">
                                <div className="flex-grow border-t border-gray-200 dark:border-gray-700"></div>
                                <span className="flex-shrink-0 mx-4 text-gray-400 dark:text-gray-500 text-xs font-bold uppercase">Or Register With</span>
                                <div className="flex-grow border-t border-gray-200 dark:border-gray-700"></div>
                            </div>

                            <button onClick={onGoogle} className="w-full flex items-center justify-center h-11 border border-gray-300 dark:border-gray-700 rounded-md shadow-sm bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
                                <img src="https://www.svgrepo.com/show/475656/google-color.svg" className="w-5 h-5 mr-3" alt="Google" />
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-200">Continue with Google</span>
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Footer */}
            <div className="bg-gray-50 dark:bg-gray-950/60 p-4 text-center border-t border-gray-100 dark:border-gray-800">
                <p className="text-xs text-gray-500 dark:text-gray-400">
                    By confirming, you agree to our <Link href="/terms" className="underline hover:text-indigo-600 dark:hover:text-indigo-400">Terms</Link> & <Link href="/privacy" className="underline hover:text-indigo-600 dark:hover:text-indigo-400">Privacy Policy</Link>.
                </p>
            </div>
        </div>
    );
}
