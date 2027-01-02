'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Check, X, BadgeCheck, Camera, ShieldAlert, ExternalLink } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/Toast';

interface VerificationRequest {
    id: string;
    user_id: string;
    name: string;
    email: string;
    photo_url?: string;
    profile_photos?: string[];
    document_url?: string;
    pose_document_url?: string | null;
    admin_notes?: string;
    confidence_tier?: 'HIGH' | 'MEDIUM' | 'LOW' | null;
    created_at: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

const PRESET_REJECTION_REASONS = [
    'Selfie was blurry or too dark — please retake in bright light',
    'Face did not clearly match your profile photos',
    'Pose did not match the requested challenge gesture',
    'Please remove sunglasses, mask, or cap before retrying',
    'Appeared to be a photo of another screen or printed image'
];

export default function VerificationPage() {
    const [requests, setRequests] = useState<VerificationRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const toast = useToast();

    // Modal State
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedReq, setSelectedReq] = useState<VerificationRequest | null>(null);
    const [actionType, setActionType] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        fetchRequests();
    }, []);

    const fetchRequests = async () => {
        try {
            const data = await api.verification.getPending();
            setRequests(Array.isArray(data) ? data : []);
        } catch (e) {
            console.error('Failed to fetch requests', e);
            toast.error('Failed to fetch requests');
        } finally {
            setLoading(false);
        }
    };

    const openActionModal = (req: VerificationRequest, type: 'APPROVED' | 'REJECTED') => {
        setSelectedReq(req);
        setActionType(type);
        setNotes(type === 'APPROVED' ? 'Live selfie matches profile photos' : '');
        setModalOpen(true);
    };

    const handleConfirmAction = async () => {
        if (!selectedReq) return;
        if (actionType === 'REJECTED' && !notes.trim()) {
            toast.error('Please enter or select a rejection reason so the user knows how to retry.');
            return;
        }

        setSubmitting(true);
        try {
            await api.verification.resolve(selectedReq.id, actionType, notes.trim());
            setRequests(prev => prev.filter(r => r.id !== selectedReq.id));
            toast.success(`Verification ${actionType.toLowerCase()} — user notified & raw selfie purged`);
            setModalOpen(false);
        } catch (e) {
            console.error('Failed to resolve', e);
            toast.error('Failed to update status.');
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) return <div className="p-8 text-center text-gray-500">Loading requests...</div>;

    return (
        <div>
            <div className="flex justify-between items-center mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800">Selfie Verification Queue</h1>
                    <p className="text-sm text-gray-500">
                        Compare live selfie side-by-side against profile photos. Raw selfies are auto-deleted after resolution.
                    </p>
                </div>
                <div className="bg-indigo-50 text-indigo-600 px-4 py-2 rounded-lg text-sm font-medium">
                    {requests.length} Pending
                </div>
            </div>

            {requests.length === 0 ? (
                <div className="text-center py-20 bg-white rounded-2xl border border-dashed border-gray-200">
                    <BadgeCheck className="mx-auto h-12 w-12 text-gray-300 mb-2" />
                    <h3 className="text-lg font-medium text-gray-900">All Caught Up</h3>
                    <p className="text-gray-500">No pending verification requests.</p>
                </div>
            ) : (
                <div className="grid gap-6">
                    {requests.map((req) => {
                        const profilePhotos = Array.isArray(req.profile_photos) && req.profile_photos.length > 0
                            ? req.profile_photos
                            : (req.photo_url ? [req.photo_url] : []);
                        const isPurged = !req.document_url || req.document_url.startsWith('purged:');

                        return (
                            <div key={req.id} className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm space-y-4">
                                {/* Header */}
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="font-bold text-gray-900 text-lg">{req.name || 'Unknown User'}</h3>
                                            {req.confidence_tier && (
                                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                    req.confidence_tier === 'HIGH'
                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        : req.confidence_tier === 'MEDIUM'
                                                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                                                }`}>
                                                    AI Tier: {req.confidence_tier}
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm text-gray-500">{req.email}</p>
                                        <p className="text-xs text-gray-400 mt-0.5">
                                            Applied: {new Date(req.created_at).toLocaleString()}
                                        </p>
                                    </div>

                                    <div className="flex gap-2">
                                        <Button
                                            onClick={() => openActionModal(req, 'APPROVED')}
                                            className="bg-green-600 hover:bg-green-700 text-white gap-2"
                                        >
                                            <Check size={16} /> Approve Blue Tick
                                        </Button>
                                        <Button
                                            onClick={() => openActionModal(req, 'REJECTED')}
                                            variant="outline"
                                            className="border-red-200 text-red-600 hover:bg-red-50 gap-2"
                                        >
                                            <X size={16} /> Reject
                                        </Button>
                                    </div>
                                </div>

                                {/* AI Pre-Check Summary */}
                                {req.admin_notes && (
                                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
                                        <ShieldAlert size={15} className="text-indigo-500 shrink-0 mt-0.5" />
                                        <span><strong>AI Note:</strong> {req.admin_notes}</span>
                                    </div>
                                )}

                                {/* Side-by-side comparison */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {/* Submitted Live Selfies */}
                                    <div className="p-3 rounded-xl bg-blue-50/40 border border-blue-200/70 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-blue-700 flex items-center gap-1.5">
                                                <Camera size={14} /> Submitted Live Selfie{req.pose_document_url ? 's (2 Steps)' : ''}
                                            </span>
                                            {!isPurged && (
                                                <a
                                                    href={req.document_url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1"
                                                >
                                                    Full size <ExternalLink size={11} />
                                                </a>
                                            )}
                                        </div>
                                        {isPurged ? (
                                            <div className="h-56 rounded-lg bg-gray-100 flex items-center justify-center text-xs text-gray-500">
                                                Selfie purged
                                            </div>
                                        ) : (
                                            <div className={`grid gap-2 ${req.pose_document_url ? 'grid-cols-2' : 'grid-cols-1'}`}>
                                                <div className="relative">
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img
                                                        src={req.document_url}
                                                        alt="Submitted neutral live selfie"
                                                        className="w-full h-56 object-contain rounded-lg bg-black/5 border border-gray-200"
                                                    />
                                                    <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-bold">
                                                        1. Neutral
                                                    </span>
                                                </div>
                                                {req.pose_document_url && (
                                                    <div className="relative">
                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                        <img
                                                            src={req.pose_document_url}
                                                            alt="Submitted pose live selfie"
                                                            className="w-full h-56 object-contain rounded-lg bg-black/5 border border-gray-200"
                                                        />
                                                        <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-blue-600/90 text-white text-[10px] font-bold">
                                                            2. Pose
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* Existing Profile Photos */}
                                    <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
                                        <span className="text-xs font-bold text-gray-700 block">
                                            Existing Profile Photos ({profilePhotos.length})
                                        </span>
                                        {profilePhotos.length === 0 ? (
                                            <div className="h-56 rounded-lg bg-gray-100 flex items-center justify-center text-xs text-gray-500">
                                                No profile photos uploaded
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                                {profilePhotos.map((pUrl, i) => (
                                                    /* eslint-disable-next-line @next/next/no-img-element */
                                                    <a key={i} href={pUrl} target="_blank" rel="noopener noreferrer" className="block">
                                                        <img
                                                            src={pUrl}
                                                            alt={`Profile ${i + 1}`}
                                                            className="w-full h-28 object-cover rounded-lg border border-gray-200 hover:opacity-90"
                                                        />
                                                    </a>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Action Modal */}
            <Modal
                isOpen={modalOpen}
                onClose={() => !submitting && setModalOpen(false)}
                title={actionType === 'APPROVED' ? 'Approve Blue Tick Verification' : 'Reject Verification'}
                description={`Are you sure you want to ${actionType.toLowerCase()} ${selectedReq?.name}'s request? The raw selfie will be purged automatically.`}
                footer={
                    <>
                        <Button variant="outline" onClick={() => setModalOpen(false)} disabled={submitting}>Cancel</Button>
                        <Button
                            onClick={handleConfirmAction}
                            disabled={submitting}
                            className={actionType === 'APPROVED' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}
                        >
                            {submitting ? 'Saving...' : `Confirm ${actionType === 'APPROVED' ? 'Approval' : 'Rejection'}`}
                        </Button>
                    </>
                }
            >
                <div className="space-y-3">
                    {actionType === 'REJECTED' && (
                        <div className="space-y-1.5">
                            <span className="text-xs font-semibold text-gray-600 block">Quick Rejection Reasons</span>
                            <div className="flex flex-wrap gap-1.5">
                                {PRESET_REJECTION_REASONS.map((reason) => (
                                    <button
                                        key={reason}
                                        type="button"
                                        onClick={() => setNotes(reason)}
                                        className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${
                                            notes === reason
                                                ? 'bg-rose-50 border-rose-400 text-rose-700 font-semibold'
                                                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                                        }`}
                                    >
                                        {reason}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    <div className="space-y-1">
                        <label className="text-sm font-medium text-gray-700">
                            {actionType === 'APPROVED' ? 'Admin Notes (Optional)' : 'Rejection Reason (Shown to User)'}
                        </label>
                        <textarea
                            className="w-full p-3 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            placeholder={actionType === 'APPROVED' ? 'Live selfie matches profile photos...' : 'Explain clearly how the user can retake...'}
                            rows={3}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                        />
                    </div>
                </div>
            </Modal>
        </div>
    );
}
