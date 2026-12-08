import { useForm, Head, Link, usePage } from '@inertiajs/react';
import GuestLayout from '@/Layouts/GuestLayout';
import { Lock, Mail, Eye, EyeOff, ArrowRight, ArrowLeft, Info, ShieldCheck, KeyRound } from 'lucide-react';
import { useState } from 'react';

export default function Login({ ssoClient = null }) {
    const [showPass, setShowPass] = useState(false);

    const { data, setData, post, processing, errors } = useForm({
        email: '',
        password: '',
        remember: false,
    });
    const flash = usePage().props.flash ?? {};

    const submit = (e) => {
        e.preventDefault();
        post('/login');
    };

    return (
        <GuestLayout>
            <Head title={ssoClient ? `Masuk ke ${ssoClient.name} — SSO` : 'Masuk — APIKMAS DJurnal SSO'} />

            <div className="space-y-6">
                {/* SSO Identity Header */}
                <div className="space-y-3">
                    {ssoClient ? (
                        <div className="flex items-start gap-3 rounded-xl border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-3.5">
                            <div className="h-8 w-8 rounded-lg bg-sky-600/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                                <KeyRound className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                                    Single Sign-On
                                </p>
                                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                    Melanjutkan ke {ssoClient.name}
                                </p>
                                {ssoClient.description && (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                                        {ssoClient.description}
                                    </p>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <ShieldCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                            <span>Single Sign-On &middot; Akun Sekolah</span>
                        </div>
                    )}

                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                            Masuk ke Akun Anda
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                            {ssoClient
                                ? 'Gunakan akun portal sekolah Anda untuk otorisasi akses.'
                                : 'Masukkan email dan kata sandi akun sekolah Anda.'}
                        </p>
                    </div>
                </div>

                {/* Redirect notification message (non-SSO redirects) */}
                {!ssoClient && flash.redirect_message && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 px-3.5 py-3">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                        <p className="text-xs text-sky-800 dark:text-sky-200 leading-relaxed">{flash.redirect_message}</p>
                    </div>
                )}

                {/* Clean SSO Form */}
                <form onSubmit={submit} className="space-y-4">
                    {/* Email */}
                    <div>
                        <label htmlFor="email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            Email
                        </label>
                        <div className="relative">
                            <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                            <input
                                id="email"
                                type="email"
                                autoComplete="email"
                                value={data.email}
                                onChange={(e) => setData('email', e.target.value)}
                                placeholder="nama@sekolah.sch.id"
                                className="block w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none transition-all"
                                autoFocus
                                required
                            />
                        </div>
                        {errors.email && (
                            <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium">{errors.email}</p>
                        )}
                    </div>

                    {/* Password */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label htmlFor="password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Kata Sandi
                            </label>
                            <span
                                title="Hubungi administrator sekolah jika lupa kata sandi"
                                className="text-[11px] font-medium text-slate-400 dark:text-slate-500"
                            >
                                Lupa sandi? Hubungi Admin
                            </span>
                        </div>
                        <div className="relative">
                            <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                            <input
                                id="password"
                                type={showPass ? 'text' : 'password'}
                                autoComplete="current-password"
                                value={data.password}
                                onChange={(e) => setData('password', e.target.value)}
                                placeholder="Masukkan kata sandi"
                                className="block w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none transition-all"
                                required
                            />
                            <button
                                type="button"
                                onClick={() => setShowPass((v) => !v)}
                                tabIndex={-1}
                                aria-label={showPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                            >
                                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                        {errors.password && (
                            <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium">{errors.password}</p>
                        )}
                    </div>

                    {/* Remember */}
                    <div className="flex items-center gap-2 pt-0.5">
                        <input
                            type="checkbox"
                            id="remember"
                            checked={data.remember}
                            onChange={(e) => setData('remember', e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500 dark:bg-slate-900"
                        />
                        <label htmlFor="remember" className="text-xs text-slate-600 dark:text-slate-400 select-none cursor-pointer">
                            Tetap masuk di perangkat ini
                        </label>
                    </div>

                    {/* Submit */}
                    <div className="pt-1">
                        <button
                            type="submit"
                            disabled={processing}
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-semibold text-sm text-white bg-sky-600 hover:bg-sky-700 active:scale-[0.99] shadow-sm shadow-sky-600/20 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {processing ? (
                                <>
                                    <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                                    </svg>
                                    <span>Memverifikasi…</span>
                                </>
                            ) : (
                                <>
                                    <span>{ssoClient ? 'Masuk & Lanjutkan' : 'Masuk'}</span>
                                    <ArrowRight className="h-4 w-4" />
                                </>
                            )}
                        </button>
                    </div>
                </form>

                {/* Minimal SSO Trust Footer & Back Link */}
                <div className="pt-2 space-y-4">
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                        <div className="h-px flex-1 bg-slate-100 dark:bg-slate-800/80" />
                        <span className="inline-flex items-center gap-1 shrink-0">
                            <Lock className="h-3 w-3" />
                            Autentikasi Terpusat OAuth 2.0 / OIDC
                        </span>
                        <div className="h-px flex-1 bg-slate-100 dark:bg-slate-800/80" />
                    </div>

                    {!ssoClient && (
                        <div className="text-center">
                            <Link
                                href="/"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                Kembali ke Beranda
                            </Link>
                        </div>
                    )}
                </div>
            </div>
        </GuestLayout>
    );
}
