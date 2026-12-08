import { Head, Link } from '@inertiajs/react';
import GuestLayout from '@/Layouts/GuestLayout';
import { AlertTriangle, ArrowLeft } from 'lucide-react';

export default function OAuthError({ title, message, backUrl }) {
    return (
        <GuestLayout>
            <Head title={title ?? 'Kesalahan SSO'} />

            <div className="text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="h-6 w-6" />
                </div>

                <div>
                    <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">
                        {title ?? 'Permintaan SSO Gagal'}
                    </h1>
                    <p className="mt-2 text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                        {message ?? 'Terjadi kesalahan saat memproses autentikasi SSO.'}
                    </p>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row justify-center gap-2.5">
                    {backUrl && (
                        <a
                            href={backUrl}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 transition-colors"
                        >
                            <ArrowLeft className="h-4 w-4" /> Kembali ke Aplikasi
                        </a>
                    )}
                    <Link
                        href="/dashboard"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-300 dark:border-gray-600 px-4 py-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                    >
                        Buka Portal Sekolah
                    </Link>
                </div>
            </div>
        </GuestLayout>
    );
}
