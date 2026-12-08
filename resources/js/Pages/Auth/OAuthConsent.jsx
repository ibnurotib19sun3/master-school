import { Head, router } from '@inertiajs/react';
import GuestLayout from '@/Layouts/GuestLayout';
import { ShieldCheck, CheckCircle2, XCircle, Lock } from 'lucide-react';
import { useState } from 'react';

export default function OAuthConsent({ consentToken, client, scopes = [], user }) {
    const [submitting, setSubmitting] = useState(null);

    const handleDecision = (decision) => {
        setSubmitting(decision);
        router.post('/oauth/authorize', {
            consent_token: consentToken,
            decision,
        }, {
            onFinish: () => setSubmitting(null),
        });
    };

    return (
        <GuestLayout>
            <Head title={`Otorisasi Akses — ${client?.name ?? 'SSO'}`} />

            <div className="space-y-5">
                <div className="text-center">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400">
                        <ShieldCheck className="h-6 w-6" />
                    </div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                        Single Sign-On (SSO)
                    </p>
                    <h1 className="mt-1 text-xl font-extrabold text-gray-900 dark:text-white">
                        Izinkan {client?.name}?
                    </h1>
                    {client?.description && (
                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                            {client.description}
                        </p>
                    )}
                </div>

                {/* User card */}
                <div className="flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/60 p-3">
                    <img
                        src={user?.avatar_url}
                        alt={user?.name}
                        className="h-10 w-10 rounded-full object-cover border border-gray-200 dark:border-gray-700"
                    />
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                            {user?.name}
                        </p>
                        <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                            {user?.email}
                        </p>
                    </div>
                </div>

                {/* Requested permissions */}
                <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-2.5">
                    <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-sky-500" />
                        Aplikasi ini akan dapat mengakses data berikut:
                    </p>
                    <ul className="space-y-2">
                        {scopes.map((scope) => (
                            <li key={scope.code} className="flex items-start gap-2 text-xs text-gray-600 dark:text-gray-300">
                                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                                <span>{scope.description}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                {/* Action buttons */}
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleDecision('deny')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-300 dark:border-gray-600 px-4 py-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 transition-colors"
                    >
                        <XCircle className="h-4 w-4" />
                        {submitting === 'deny' ? 'Menolak…' : 'Tolak'}
                    </button>
                    <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleDecision('approve')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition-colors shadow-sm"
                    >
                        <CheckCircle2 className="h-4 w-4" />
                        {submitting === 'approve' ? 'Memproses…' : 'Izinkan & Lanjutkan'}
                    </button>
                </div>
            </div>
        </GuestLayout>
    );
}
