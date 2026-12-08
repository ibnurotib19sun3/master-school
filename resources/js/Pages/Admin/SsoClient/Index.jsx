import AppLayout from '@/Layouts/AppLayout';
import { router, useForm, usePage } from '@inertiajs/react';
import { Card, CardHeader, CardBody, CardTitle } from '@/Components/ui/Card';
import Button from '@/Components/ui/Button';
import Modal from '@/Components/ui/Modal';
import ConfirmDialog from '@/Components/ui/ConfirmDialog';
import Badge from '@/Components/ui/Badge';
import { Input } from '@/Components/ui/Input';
import {
    Lock, Plus, Pencil, Trash2, Copy, Check, CheckCircle2, AlertTriangle,
    RefreshCw, ShieldOff, Globe, Code2, ChevronDown, ShieldCheck, KeyRound,
} from 'lucide-react';
import { useState } from 'react';

function formatDate(dt) {
    if (!dt) return '–';
    return new Date(dt).toLocaleDateString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
}

async function copyToClipboard(value) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    if (!ok) throw new Error('execCommand copy failed');
}

function CopyButton({ value, label = 'Salin', onCopied }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await copyToClipboard(value);
            setCopied(true);
            onCopied?.(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            onCopied?.(false);
        }
    };
    return (
        <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 transition-colors shrink-0"
        >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Tersalin' : label}
        </button>
    );
}

function buildLaravelEnvSnippet(issuer) {
    return `SSO_ISSUER=${issuer}
SSO_CLIENT_ID=sso_xxxxxxxxxxxxxxxxxxxxxxxx
SSO_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SSO_REDIRECT_URI=\${APP_URL}/auth/sso/callback`;
}

function buildLaravelControllerSnippet() {
    return `<?php

namespace App\\Http\\Controllers\\Auth;

use App\\Http\\Controllers\\Controller;
use App\\Models\\User;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\Auth;
use Illuminate\\Support\\Facades\\Http;
use Illuminate\\Support\\Str;

class SsoController extends Controller
{
    // Route::get('/auth/sso/redirect', [SsoController::class, 'redirect'])->name('sso.redirect');
    public function redirect(Request $request)
    {
        $state        = Str::random(40);
        $nonce        = Str::random(40);
        $codeVerifier = Str::random(64);
        $challenge    = rtrim(strtr(base64_encode(hash('sha256', $codeVerifier, true)), '+/', '-_'), '=');

        $request->session()->put([
            'sso_state'         => $state,
            'sso_nonce'         => $nonce,
            'sso_code_verifier' => $codeVerifier,
        ]);

        $query = http_build_query([
            'client_id'             => config('services.sso.client_id'),
            'redirect_uri'          => config('services.sso.redirect_uri'),
            'response_type'         => 'code',
            'scope'                 => 'openid profile email school',
            'state'                 => $state,
            'nonce'                 => $nonce,
            'code_challenge'        => $challenge,
            'code_challenge_method' => 'S256',
        ]);

        return redirect(rtrim(config('services.sso.issuer'), '/') . '/oauth/authorize?' . $query);
    }

    // Route::get('/auth/sso/callback', [SsoController::class, 'callback'])->name('sso.callback');
    public function callback(Request $request)
    {
        if ($request->filled('error')) {
            return redirect()->route('login')->withErrors([
                'email' => $request->query('error_description', 'Login SSO dibatalkan.'),
            ]);
        }

        $expectedState = $request->session()->pull('sso_state');
        $codeVerifier  = $request->session()->pull('sso_code_verifier');

        if (!$expectedState || !hash_equals($expectedState, (string) $request->query('state'))) {
            abort(403, 'Invalid SSO state.');
        }

        $issuer = rtrim(config('services.sso.issuer'), '/');

        // 1. Tukar authorization code menjadi access_token & id_token
        $tokenRes = Http::asForm()->post("{$issuer}/oauth/token", [
            'grant_type'    => 'authorization_code',
            'client_id'     => config('services.sso.client_id'),
            'client_secret' => config('services.sso.client_secret'),
            'redirect_uri'  => config('services.sso.redirect_uri'),
            'code'          => $request->query('code'),
            'code_verifier' => $codeVerifier,
        ])->throw()->json();

        // 2. Ambil profil lengkap user (termasuk roles, nip, nisn, rombel)
        $ssoUser = Http::withToken($tokenRes['access_token'])
            ->get("{$issuer}/api/oauth/userinfo")
            ->throw()
            ->json();

        // 3. Account Linking bertahap agar user lama (CBT/dll.) tetap nyambung:
        //    sso_id -> nisn/nip -> email -> buat user baru
        $user = User::where('sso_id', $ssoUser['sub'])->first();

        if (!$user && !empty($ssoUser['nisn'])) {
            $user = User::where('nisn', $ssoUser['nisn'])->first();
        }
        if (!$user && !empty($ssoUser['nip'])) {
            $user = User::where('nip', $ssoUser['nip'])->first();
        }
        if (!$user && !empty($ssoUser['email'])) {
            $user = User::where('email', $ssoUser['email'])->first();
        }

        if (!$user) {
            $user = new User();
            $user->password = bcrypt(Str::random(32));
        }

        $user->sso_id   = $ssoUser['sub'];
        $user->name     = $ssoUser['name'];
        $user->email    = $ssoUser['email'] ?? $user->email;
        // Contoh sinkronisasi detail sekolah (sesuaikan kolom lokal aplikasi Anda):
        // $user->nip    = $ssoUser['nip'] ?? null;
        // $user->nisn   = $ssoUser['nisn'] ?? null;
        // $user->rombel = $ssoUser['rombel']['nama'] ?? null;
        $user->save();

        Auth::login($user, true);
        $request->session()->regenerate();

        return redirect()->intended('/dashboard');
    }
}`;
}

const SAMPLE_USERINFO = `{
  "sub": "42",
  "name": "AHMAD FAUZI",
  "nama_lengkap": "AHMAD FAUZI",
  "preferred_username": "0081234567",
  "username": "0081234567",
  "email": "ahmad@sekolah.sch.id",
  "email_verified": true,
  "picture": "https://portal.sekolah.sch.id/storage/avatars/...",
  "phone_number": "08123456789",
  "gender": "L",
  "birthdate": "2009-05-12",
  "is_active": true,
  "roles": ["siswa"],
  "profile_type": "siswa",
  "nip": null,
  "nis": "20260015",
  "nisn": "0081234567",
  "rombel": {
    "id": 3,
    "nama": "X-TI",
    "tingkat": "X",
    "kelas": "X",
    "jenjang": "SMK",
    "jurusan_id": 1,
    "jurusan": "Teknik Informatika",
    "jurusan_kode": "TI",
    "tahun_ajaran": "2026/2027"
  },
  "guru": null,
  "siswa": {
    "id": 15,
    "nis": "20260015",
    "nisn": "0081234567",
    "status_siswa": "Aktif",
    "rombel_id": 3,
    "rombel": { "...": "..." },
    "jurusan": { "id": 1, "kode": "TI", "nama": "Teknik Informatika" }
  },
  "tatausaha": null
}`;

const EMPTY_FORM = {
    name: '',
    description: '',
    redirect_uris: '',
    logout_uri: '',
    allowed_roles: [],
    is_confidential: true,
    auto_approve: true,
    is_active: true,
};

export default function SsoClientIndex({
    clients = [],
    roles = [],
    issuer,
    discoveryUrl,
    jwksUrl,
    authorizeUrl,
    tokenUrl,
    userinfoUrl,
    keyId,
}) {
    const { props } = usePage();
    const flash = props.flash ?? {};
    const creds = flash.sso_credentials ?? null;

    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [rotateTarget, setRotateTarget] = useState(null);
    const [revokeTarget, setRevokeTarget] = useState(null);
    const [showDocs, setShowDocs] = useState(false);
    const [docTab, setDocTab] = useState('env');
    const [copyToast, setCopyToast] = useState(null);

    const handleCopied = (ok = true) => {
        setCopyToast(ok ? 'success' : 'error');
        setTimeout(() => setCopyToast(null), 2200);
    };

    const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm(EMPTY_FORM);

    const openCreate = () => {
        setEditing(null);
        reset();
        clearErrors();
        setModalOpen(true);
    };

    const openEdit = (client) => {
        setEditing(client);
        clearErrors();
        setData({
            name: client.name ?? '',
            description: client.description ?? '',
            redirect_uris: (client.redirect_uris ?? []).join('\n'),
            logout_uri: client.logout_uri ?? '',
            allowed_roles: client.allowed_roles ?? [],
            is_confidential: client.is_confidential ?? true,
            auto_approve: client.auto_approve ?? true,
            is_active: client.is_active ?? true,
        });
        setModalOpen(true);
    };

    const toggleRole = (role) => {
        const current = data.allowed_roles ?? [];
        if (current.includes(role)) {
            setData('allowed_roles', current.filter((r) => r !== role));
        } else {
            setData('allowed_roles', [...current, role]);
        }
    };

    const submit = (e) => {
        e.preventDefault();
        if (editing) {
            put(`/admin/sso-client/${editing.id}`, {
                onSuccess: () => { setModalOpen(false); setEditing(null); },
            });
        } else {
            post('/admin/sso-client', {
                onSuccess: () => { setModalOpen(false); reset(); },
            });
        }
    };

    const oidcEndpoints = [
        { label: 'OIDC Discovery', url: discoveryUrl },
        { label: 'JWKS (Public Key)', url: jwksUrl },
        { label: 'Authorize Endpoint', url: authorizeUrl },
        { label: 'Token Endpoint', url: tokenUrl },
        { label: 'UserInfo Endpoint', url: userinfoUrl },
    ];

    return (
        <AppLayout title="SSO / OAuth 2.0 & OIDC">
            <div className="space-y-5">
                {flash.success && !creds && (
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0" /> {flash.success}
                    </div>
                )}

                {/* Banner sekali tampil untuk Client ID & Client Secret */}
                {creds && (
                    <div className="rounded-xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold text-sm">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            {creds.action === 'rotated'
                                ? `Client Secret baru untuk "${creds.name}" — salin sekarang, tidak akan ditampilkan lagi`
                                : `Aplikasi SSO "${creds.name}" berhasil dibuat — salin Client Secret sekarang, tidak akan ditampilkan lagi`}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            <div className="bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                                <p className="text-[11px] font-semibold uppercase text-gray-400 mb-0.5">Client ID</p>
                                <div className="flex items-center gap-2">
                                    <code className="flex-1 text-xs font-mono text-gray-800 dark:text-gray-200 break-all">{creds.client_id}</code>
                                    <CopyButton value={creds.client_id} onCopied={handleCopied} />
                                </div>
                            </div>
                            {creds.client_secret && (
                                <div className="bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                                    <p className="text-[11px] font-semibold uppercase text-gray-400 mb-0.5">Client Secret</p>
                                    <div className="flex items-center gap-2">
                                        <code className="flex-1 text-xs font-mono text-gray-800 dark:text-gray-200 break-all">{creds.client_secret}</code>
                                        <CopyButton value={creds.client_secret} onCopied={handleCopied} />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Info OIDC Server */}
                <Card>
                    <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                        <CardTitle className="flex items-center gap-2 text-sm">
                            <ShieldCheck className="h-4 w-4 text-emerald-500" />
                            Endpoint OAuth 2.0 / OpenID Connect (OIDC)
                        </CardTitle>
                        <span className="text-[11px] font-mono text-gray-400">
                            RS256 · Key ID: {keyId}
                        </span>
                    </CardHeader>
                    <CardBody className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {oidcEndpoints.map((ep) => (
                            <div key={ep.label} className="rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/40 px-3 py-2">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">{ep.label}</span>
                                    <CopyButton value={ep.url} label="" onCopied={handleCopied} />
                                </div>
                                <code className="block text-[11px] font-mono text-sky-700 dark:text-sky-400 break-all mt-0.5">
                                    {ep.url}
                                </code>
                            </div>
                        ))}
                    </CardBody>
                </Card>

                {/* Daftar Aplikasi Klien SSO */}
                <Card>
                    <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                        <CardTitle className="flex items-center gap-2">
                            <Lock className="h-5 w-5 text-sky-500" />
                            Aplikasi Klien SSO ({clients.length})
                        </CardTitle>
                        <Button icon={Plus} onClick={openCreate}>Tambah Aplikasi</Button>
                    </CardHeader>
                    <CardBody className="p-0">
                        {clients.length === 0 ? (
                            <div className="py-14 text-center text-gray-400 dark:text-gray-500 px-4">
                                <Lock className="h-9 w-9 mx-auto mb-2 opacity-40" />
                                <p className="text-sm">Belum ada aplikasi klien SSO terdaftar.</p>
                                <p className="text-xs mt-1">Tambahkan aplikasi seperti CBT, E-Learning, atau Perpustakaan agar bisa login menggunakan akun portal sekolah.</p>
                            </div>
                        ) : (
                            <>
                                {/* Mobile list */}
                                <div className="md:hidden divide-y divide-gray-100 dark:divide-gray-800">
                                    {clients.map((c) => (
                                        <div key={c.id} className="p-4 space-y-2.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-semibold text-sm text-gray-900 dark:text-gray-100">{c.name}</span>
                                                        <Badge color={c.is_active ? 'green' : 'red'}>
                                                            {c.is_active ? 'Aktif' : 'Nonaktif'}
                                                        </Badge>
                                                    </div>
                                                    {c.description && <p className="text-xs text-gray-500 mt-0.5">{c.description}</p>}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-gray-900/60 rounded-lg px-2.5 py-1.5">
                                                <code className="text-xs font-mono text-gray-700 dark:text-gray-300 flex-1 break-all">{c.client_id}</code>
                                                <CopyButton value={c.client_id} label="" onCopied={handleCopied} />
                                            </div>
                                            <div className="text-xs text-gray-500 space-y-1">
                                                <p><span className="font-medium">Callback:</span> {(c.redirect_uris ?? []).join(', ')}</p>
                                                <p><span className="font-medium">Role:</span> {c.allowed_roles?.length ? c.allowed_roles.join(', ') : 'Semua Role'}</p>
                                                <p><span className="font-medium">Terakhir dipakai:</span> {formatDate(c.last_used_at)}</p>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5 pt-1">
                                                <button onClick={() => openEdit(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-600 bg-sky-50 dark:bg-sky-900/30 dark:text-sky-400">
                                                    <Pencil className="h-3.5 w-3.5" /> Edit
                                                </button>
                                                {c.is_confidential && (
                                                    <button onClick={() => setRotateTarget(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400">
                                                        <RefreshCw className="h-3.5 w-3.5" /> Putar Secret
                                                    </button>
                                                )}
                                                <button onClick={() => setDeleteTarget(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 bg-rose-50 dark:bg-rose-900/30 dark:text-rose-400">
                                                    <Trash2 className="h-3.5 w-3.5" /> Hapus
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Desktop table */}
                                <div className="hidden md:block overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead className="bg-gray-50 dark:bg-gray-900/50 text-xs uppercase text-gray-500">
                                            <tr>
                                                <th className="px-4 py-3 text-left font-medium">Aplikasi</th>
                                                <th className="px-4 py-3 text-left font-medium">Client ID</th>
                                                <th className="px-4 py-3 text-left font-medium">Redirect URI</th>
                                                <th className="px-4 py-3 text-left font-medium">Akses & Mode</th>
                                                <th className="px-4 py-3 text-left font-medium">Aktivitas</th>
                                                <th className="px-4 py-3 text-right font-medium">Aksi</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                            {clients.map((c) => (
                                                <tr key={c.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40">
                                                    <td className="px-4 py-3 align-top">
                                                        <div className="flex items-center gap-2">
                                                            <span className="font-semibold text-gray-900 dark:text-gray-100">{c.name}</span>
                                                            <Badge color={c.is_active ? 'green' : 'red'}>
                                                                {c.is_active ? 'Aktif' : 'Nonaktif'}
                                                            </Badge>
                                                        </div>
                                                        {c.description && (
                                                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 max-w-xs">{c.description}</p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        <div className="flex items-center gap-1">
                                                            <code className="text-xs font-mono bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded text-gray-700 dark:text-gray-300">
                                                                {c.client_id}
                                                            </code>
                                                            <CopyButton value={c.client_id} label="" onCopied={handleCopied} />
                                                        </div>
                                                        <span className="inline-block mt-1 text-[11px] text-gray-400">
                                                            {c.is_confidential ? 'Confidential (Secret + PKCE)' : 'Public (PKCE only)'}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        <div className="space-y-1 max-w-xs">
                                                            {(c.redirect_uris ?? []).map((uri, idx) => (
                                                                <code key={idx} className="block text-[11px] font-mono text-gray-600 dark:text-gray-300 break-all">
                                                                    {uri}
                                                                </code>
                                                            ))}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 align-top space-y-1">
                                                        <div className="flex flex-wrap gap-1">
                                                            {c.allowed_roles?.length ? (
                                                                c.allowed_roles.slice(0, 3).map((r) => (
                                                                    <Badge key={r} color="blue">{r}</Badge>
                                                                ))
                                                            ) : (
                                                                <Badge color="gray">Semua Role</Badge>
                                                            )}
                                                            {c.allowed_roles?.length > 3 && (
                                                                <Badge color="gray">+{c.allowed_roles.length - 3}</Badge>
                                                            )}
                                                        </div>
                                                        <p className="text-[11px] text-gray-400">
                                                            {c.auto_approve ? 'Auto-approve (internal)' : 'Layar persetujuan (consent)'}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3 align-top text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                                                        <div>Terakhir: {c.last_used_at ? formatDate(c.last_used_at) : <span className="italic text-gray-400">Belum pernah</span>}</div>
                                                        <div className="text-[11px] text-gray-400 mt-0.5">
                                                            Token aktif: <span className="font-semibold text-gray-600 dark:text-gray-300">{c.active_tokens_count ?? 0}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center gap-1.5">
                                                            <button
                                                                onClick={() => openEdit(c)}
                                                                title="Edit aplikasi"
                                                                className="p-1.5 rounded-lg text-sky-600 bg-sky-50 hover:bg-sky-100 dark:bg-sky-900/30 dark:text-sky-400 transition-colors"
                                                            >
                                                                <Pencil className="h-3.5 w-3.5" />
                                                            </button>
                                                            {c.is_confidential && (
                                                                <button
                                                                    onClick={() => setRotateTarget(c)}
                                                                    title="Buat ulang Client Secret"
                                                                    className="p-1.5 rounded-lg text-amber-600 bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 transition-colors"
                                                                >
                                                                    <RefreshCw className="h-3.5 w-3.5" />
                                                                </button>
                                                            )}
                                                            <button
                                                                onClick={() => setRevokeTarget(c)}
                                                                title="Cabut semua token aktif"
                                                                className="p-1.5 rounded-lg text-purple-600 bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/30 dark:text-purple-400 transition-colors"
                                                            >
                                                                <ShieldOff className="h-3.5 w-3.5" />
                                                            </button>
                                                            <button
                                                                onClick={() => setDeleteTarget(c)}
                                                                title="Hapus aplikasi"
                                                                className="p-1.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/30 dark:text-rose-400 transition-colors"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </CardBody>
                </Card>

                {/* Panduan & Kode Integrasi Laravel (CBT / Aplikasi Lain) */}
                <Card>
                    <button
                        type="button"
                        onClick={() => setShowDocs((v) => !v)}
                        className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-gray-50/60 dark:hover:bg-gray-800/40 transition-colors rounded-xl"
                    >
                        <div className="flex items-center gap-2.5">
                            <Code2 className="h-5 w-5 text-sky-500" />
                            <div>
                                <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                                    Panduan & Contoh Kode Integrasi Laravel (CBT / Aplikasi Klien)
                                </p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    Konfigurasi .env, SsoController lengkap (PKCE + Account Linking NIP/NISN/Rombel), dan format respons UserInfo
                                </p>
                            </div>
                        </div>
                        <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${showDocs ? 'rotate-180' : ''}`} />
                    </button>

                    {showDocs && (
                        <CardBody className="border-t border-gray-100 dark:border-gray-800 space-y-4">
                            <div className="flex flex-wrap gap-2">
                                {[
                                    { id: 'env', label: '1. Konfigurasi .env & Services' },
                                    { id: 'controller', label: '2. SsoController.php (Siap Pakai)' },
                                    { id: 'userinfo', label: '3. Format JSON UserInfo' },
                                ].map((t) => (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setDocTab(t.id)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                            docTab === t.id
                                                ? 'bg-sky-600 text-white'
                                                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                                        }`}
                                    >
                                        {t.label}
                                    </button>
                                ))}
                            </div>

                            {docTab === 'env' && (
                                <div className="space-y-3">
                                    <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                                        <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-900/60 border-b border-gray-200 dark:border-gray-700">
                                            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">.env (Aplikasi Klien, mis. CBT)</span>
                                            <CopyButton value={buildLaravelEnvSnippet(issuer)} onCopied={handleCopied} />
                                        </div>
                                        <pre className="p-3 text-xs font-mono text-gray-800 dark:text-gray-200 overflow-x-auto bg-white dark:bg-gray-950">
                                            {buildLaravelEnvSnippet(issuer)}
                                        </pre>
                                    </div>
                                    <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                                        <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-900/60 border-b border-gray-200 dark:border-gray-700">
                                            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">config/services.php</span>
                                            <CopyButton
                                                value={`'sso' => [\n    'issuer'        => env('SSO_ISSUER'),\n    'client_id'     => env('SSO_CLIENT_ID'),\n    'client_secret' => env('SSO_CLIENT_SECRET'),\n    'redirect_uri'  => env('SSO_REDIRECT_URI'),\n],`}
                                                onCopied={handleCopied}
                                            />
                                        </div>
                                        <pre className="p-3 text-xs font-mono text-gray-800 dark:text-gray-200 overflow-x-auto bg-white dark:bg-gray-950">
{`'sso' => [
    'issuer'        => env('SSO_ISSUER'),
    'client_id'     => env('SSO_CLIENT_ID'),
    'client_secret' => env('SSO_CLIENT_SECRET'),
    'redirect_uri'  => env('SSO_REDIRECT_URI'),
],`}
                                        </pre>
                                    </div>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        Tambahkan juga kolom <code className="px-1 py-0.5 rounded bg-gray-100 dark:bg-gray-800">sso_id</code> (string, nullable, unique) pada tabel <code className="px-1 py-0.5 rounded bg-gray-100 dark:bg-gray-800">users</code> di aplikasi klien agar akun lama dan baru selalu terhubung ke ID unik portal sekolah.
                                    </p>
                                </div>
                            )}

                            {docTab === 'controller' && (
                                <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                                    <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-900/60 border-b border-gray-200 dark:border-gray-700">
                                        <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">app/Http/Controllers/Auth/SsoController.php</span>
                                        <CopyButton value={buildLaravelControllerSnippet()} onCopied={handleCopied} />
                                    </div>
                                    <pre className="p-3 text-xs font-mono text-gray-800 dark:text-gray-200 overflow-x-auto max-h-96 bg-white dark:bg-gray-950">
                                        {buildLaravelControllerSnippet()}
                                    </pre>
                                </div>
                            )}

                            {docTab === 'userinfo' && (
                                <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                                    <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-900/60 border-b border-gray-200 dark:border-gray-700">
                                        <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">GET {userinfoUrl}</span>
                                        <CopyButton value={SAMPLE_USERINFO} onCopied={handleCopied} />
                                    </div>
                                    <pre className="p-3 text-xs font-mono text-gray-800 dark:text-gray-200 overflow-x-auto max-h-96 bg-white dark:bg-gray-950">
                                        {SAMPLE_USERINFO}
                                    </pre>
                                </div>
                            )}
                        </CardBody>
                    )}
                </Card>
            </div>

            {/* Modal Tambah / Edit Aplikasi SSO */}
            <Modal
                show={modalOpen}
                onClose={() => setModalOpen(false)}
                title={editing ? `Edit Aplikasi SSO — ${editing.name}` : 'Tambah Aplikasi Klien SSO'}
                size="lg"
            >
                <form onSubmit={submit} className="space-y-4">
                    <Input
                        label="Nama Aplikasi"
                        value={data.name}
                        onChange={(e) => setData('name', e.target.value)}
                        placeholder="Contoh: CBT Sekolah, Perpustakaan Digital"
                        error={errors.name}
                        required
                    />

                    <Input
                        label="Deskripsi Singkat (Opsional)"
                        value={data.description}
                        onChange={(e) => setData('description', e.target.value)}
                        placeholder="Contoh: Aplikasi Ujian Berbasis Komputer"
                        error={errors.description}
                    />

                    <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                            Redirect URI / Callback URL <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                            rows={3}
                            value={data.redirect_uris}
                            onChange={(e) => setData('redirect_uris', e.target.value)}
                            placeholder={"https://cbt.sekolah.sch.id/auth/sso/callback\nhttp://cbt.test/auth/sso/callback"}
                            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs font-mono text-gray-800 dark:text-gray-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none"
                            required
                        />
                        <p className="mt-1 text-[11px] text-gray-400">
                            Pisahkan dengan baris baru jika aplikasi punya lebih dari satu URL callback (mis. production &amp; local).
                        </p>
                        {errors.redirect_uris && <p className="mt-1 text-xs text-rose-500">{errors.redirect_uris}</p>}
                    </div>

                    <Input
                        label="Single Logout URL (Opsional)"
                        value={data.logout_uri}
                        onChange={(e) => setData('logout_uri', e.target.value)}
                        placeholder="Contoh: http://spp-cbt.test:8080/smk-contoh/auth/sso/logout"
                        error={errors.logout_uri}
                    />

                    {/* Filter Role */}
                    <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                            Role yang Diizinkan (kosongkan jika semua role boleh masuk)
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 bg-gray-50/60 dark:bg-gray-900/30">
                            {roles.map((role) => {
                                const checked = (data.allowed_roles ?? []).includes(role);
                                return (
                                    <label key={role} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleRole(role)}
                                            className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                                        />
                                        <span className="truncate">{role}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>

                    {/* Opsi keamanan & persetujuan */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        <label className="flex items-start gap-2 rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={data.auto_approve}
                                onChange={(e) => setData('auto_approve', e.target.checked)}
                                className="mt-0.5 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                            />
                            <span className="text-xs">
                                <span className="font-semibold block text-gray-800 dark:text-gray-200">Auto-Approve</span>
                                <span className="text-gray-400 text-[11px]">Lewati layar konfirmasi (cocok untuk app internal)</span>
                            </span>
                        </label>

                        <label className="flex items-start gap-2 rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={data.is_confidential}
                                onChange={(e) => setData('is_confidential', e.target.checked)}
                                className="mt-0.5 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                            />
                            <span className="text-xs">
                                <span className="font-semibold block text-gray-800 dark:text-gray-200">Confidential Client</span>
                                <span className="text-gray-400 text-[11px]">Wajib pakai Client Secret (Laravel/Backend)</span>
                            </span>
                        </label>

                        <label className="flex items-start gap-2 rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={data.is_active}
                                onChange={(e) => setData('is_active', e.target.checked)}
                                className="mt-0.5 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                            />
                            <span className="text-xs">
                                <span className="font-semibold block text-gray-800 dark:text-gray-200">Aktif</span>
                                <span className="text-gray-400 text-[11px]">Izinkan proses login SSO untuk aplikasi ini</span>
                            </span>
                        </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
                        <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
                        <Button type="submit" disabled={processing}>
                            {processing ? 'Menyimpan…' : editing ? 'Simpan Perubahan' : 'Buat Aplikasi SSO'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Konfirmasi Hapus */}
            <ConfirmDialog
                show={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => {
                    router.delete(`/admin/sso-client/${deleteTarget.id}`, {
                        onFinish: () => setDeleteTarget(null),
                    });
                }}
                title="Hapus Aplikasi SSO"
                message={`Yakin ingin menghapus "${deleteTarget?.name}"? Aplikasi ini tidak akan lagi bisa login menggunakan SSO sekolah.`}
                confirmText="Ya, Hapus"
                danger
            />

            {/* Konfirmasi Putar Secret */}
            <ConfirmDialog
                show={!!rotateTarget}
                onClose={() => setRotateTarget(null)}
                onConfirm={() => {
                    router.post(`/admin/sso-client/${rotateTarget.id}/regenerate-secret`, {}, {
                        onFinish: () => setRotateTarget(null),
                    });
                }}
                title="Buat Ulang Client Secret"
                message={`Client Secret lama untuk "${rotateTarget?.name}" akan langsung tidak berlaku. Anda harus memperbarui SSO_CLIENT_SECRET di .env aplikasi tersebut.`}
                confirmText="Ya, Buat Secret Baru"
            />

            {/* Konfirmasi Cabut Token */}
            <ConfirmDialog
                show={!!revokeTarget}
                onClose={() => setRevokeTarget(null)}
                onConfirm={() => {
                    router.post(`/admin/sso-client/${revokeTarget.id}/revoke-tokens`, {}, {
                        onFinish: () => setRevokeTarget(null),
                    });
                }}
                title="Cabut Semua Token Aktif"
                message={`Semua access token OAuth aktif milik "${revokeTarget?.name}" akan langsung dicabut.`}
                confirmText="Ya, Cabut Token"
                danger
            />

            {/* Toast Copy */}
            {copyToast && (
                <div className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-2 ${
                    copyToast === 'success'
                        ? 'bg-gray-900 text-white dark:bg-emerald-600'
                        : 'bg-rose-600 text-white'
                }`}>
                    {copyToast === 'success' ? <Check className="h-4 w-4 text-emerald-400 dark:text-white" /> : <AlertTriangle className="h-4 w-4" />}
                    {copyToast === 'success' ? 'Berhasil disalin ke clipboard' : 'Gagal menyalin'}
                </div>
            )}
        </AppLayout>
    );
}
