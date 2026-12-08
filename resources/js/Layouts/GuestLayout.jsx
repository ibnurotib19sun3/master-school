import { usePage } from '@inertiajs/react';
import ThemeToggle from '@/Components/ThemeToggle';
import { ShieldCheck, BookOpenCheck, FileCheck2 } from 'lucide-react';

export default function GuestLayout({ children }) {
    const { props } = usePage();
    const appVersion = props.app_version;
    const namaSekolah = props.sekolah?.nama_sekolah;

    return (
        <div className="min-h-screen w-full flex flex-col lg:flex-row bg-white dark:bg-slate-950 font-sans antialiased selection:bg-sky-500 selection:text-white">
            {/* ═══════════════════════════════════════════════════════════════════
                LEFT PANEL: Theme-Adaptive Clean Surface (Light / Dark) + 3D Art
               ═══════════════════════════════════════════════════════════════════ */}
            <aside className="hidden lg:flex lg:w-[52%] xl:w-[54%] relative flex-col justify-between p-10 xl:p-14 overflow-hidden bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white transition-colors duration-200 select-none">
                {/* Soft ambient highlight behind 3D artwork */}
                <div
                    className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[32rem] h-[32rem] rounded-full blur-3xl bg-sky-400/15 dark:bg-sky-500/15"
                />
                <div
                    className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full blur-3xl bg-sky-300/20 dark:bg-sky-600/10"
                />
                <div
                    className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 rounded-full blur-3xl bg-indigo-200/25 dark:bg-indigo-600/10"
                />

                {/* Subtle theme-adaptive dot grid */}
                <div
                    className="pointer-events-none absolute inset-0 opacity-[0.06] dark:opacity-[0.06] text-slate-900 dark:text-white"
                    style={{
                        backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
                        backgroundSize: '26px 26px',
                    }}
                />

                {/* Top Brand Bar */}
                <div className="relative z-10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 shadow-xs p-1.5 flex items-center justify-center shrink-0">
                            <img
                                src="/logodjurnalwarna.svg"
                                alt="APIKMAS DJurnal"
                                className="h-full w-full object-contain"
                            />
                        </div>
                        <div className="leading-tight min-w-0">
                            <div className="flex items-center gap-2">
                                <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                                    APIKMAS <span className="text-sky-600 dark:text-sky-400">DJurnal</span>
                                </span>
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-sky-100/80 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-[10px] font-bold tracking-wider text-sky-700 dark:text-sky-300 uppercase">
                                    SSO
                                </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[270px] font-medium">
                                {namaSekolah || 'Sistem Administrasi & Jurnal Digital'}
                            </p>
                        </div>
                    </div>

                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 text-xs font-medium text-slate-600 dark:text-slate-300 shadow-2xs shrink-0">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                        <span>Identity Provider</span>
                    </div>
                </div>

                {/* Centerpiece: Crisp Transparent 3D Illustration */}
                <div className="relative z-10 flex-1 flex items-center justify-center my-4">
                    <div className="relative w-full max-w-[430px] xl:max-w-[470px] aspect-square flex items-center justify-center">
                        <img
                            src="/images/sso-school-3d.png"
                            alt="Ilustrasi 3D Administrasi dan Jurnal Digital Sekolah"
                            className="w-full h-full object-contain sso-float drop-shadow-[0_20px_32px_rgba(15,23,42,0.16)] dark:drop-shadow-[0_24px_38px_rgba(2,6,23,0.65)]"
                        />
                    </div>
                </div>

                {/* Bottom Copy & Clean Capability Strip */}
                <div className="relative z-10 max-w-lg space-y-5">
                    <div>
                        <h2 className="text-2xl xl:text-[28px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug">
                            Satu Akun untuk Seluruh Layanan Digital Sekolah
                        </h2>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                            Kelola jurnal mengajar, presensi, administrasi persuratan TTE, serta akses aplikasi sekolah terintegrasi dengan satu autentikasi terpusat.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 shadow-2xs">
                            <BookOpenCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                            Jurnal &amp; Presensi Digital
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 shadow-2xs">
                            <FileCheck2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                            Administrasi &amp; TTE
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 shadow-2xs">
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            OAuth 2.0 / OIDC
                        </span>
                    </div>
                </div>
            </aside>

            {/* ═══════════════════════════════════════════════════════════════════
                RIGHT PANEL: Minimal Clean SSO Auth Surface
               ═══════════════════════════════════════════════════════════════════ */}
            <main className="flex-1 min-h-screen flex flex-col justify-between bg-white dark:bg-slate-950 lg:border-l lg:border-slate-200/80 dark:lg:border-slate-800/80 px-6 sm:px-10 lg:px-14 xl:px-20 py-7 transition-colors duration-200 overflow-y-auto">
                {/* Top Bar: Mobile brand + ThemeToggle */}
                <div className="w-full flex items-center justify-between">
                    <div className="flex items-center gap-2.5 lg:hidden">
                        <div className="h-8 w-8 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1.5 flex items-center justify-center">
                            <img src="/logodjurnalwarna.svg" alt="APIKMAS DJurnal" className="h-full w-full object-contain" />
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                                APIKMAS <span className="text-sky-600 dark:text-sky-400">DJurnal</span>
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[9px] font-semibold text-sky-700 dark:text-sky-300 uppercase">
                                SSO
                            </span>
                        </div>
                    </div>

                    <div className="ml-auto">
                        <ThemeToggle />
                    </div>
                </div>

                {/* Centered Auth Content */}
                <div className="flex-1 flex items-center justify-center py-8">
                    <div className="w-full max-w-[380px]">
                        {children}
                    </div>
                </div>

                {/* Minimal Footer */}
                <footer className="pt-5 border-t border-slate-100 dark:border-slate-900 flex flex-col sm:flex-row items-center justify-between gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                    <span>&copy; {new Date().getFullYear()} APIKMAS DJurnal &middot; Mafatih Inovasi Teknologi</span>
                    {appVersion && <span className="font-mono">v{appVersion}</span>}
                </footer>
            </main>

            <style>{`
                @keyframes ssoFloat {
                    0%, 100% { transform: translateY(0px); }
                    50%      { transform: translateY(-8px); }
                }
                .sso-float {
                    animation: ssoFloat 7s ease-in-out infinite;
                }
            `}</style>
        </div>
    );
}
