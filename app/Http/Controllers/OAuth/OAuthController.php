<?php

namespace App\Http\Controllers\OAuth;

use App\Http\Controllers\Controller;
use App\Models\OAuthAccessToken;
use App\Models\OAuthAuthorizationCode;
use App\Models\OAuthClient;
use App\Models\User;
use App\Services\OidcService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Inertia;

class OAuthController extends Controller
{
    public function __construct(
        private readonly OidcService $oidc
    ) {}

    /**
     * GET /.well-known/openid-configuration
     */
    public function discovery(Request $request): JsonResponse
    {
        return response()
            ->json($this->oidc->discoveryDocument($request))
            ->header('Cache-Control', 'public, max-age=3600');
    }

    /**
     * GET /.well-known/jwks.json
     */
    public function jwks(): JsonResponse
    {
        return response()
            ->json($this->oidc->getJwks())
            ->header('Cache-Control', 'public, max-age=3600');
    }

    /**
     * GET /oauth/authorize
     * RFC 6749 §4.1.1 + OIDC Core 1.0 + PKCE (RFC 7636)
     */
    public function authorize(Request $request)
    {
        $clientId            = trim((string) $request->query('client_id', ''));
        $redirectUri         = trim((string) $request->query('redirect_uri', ''));
        $responseType        = trim((string) $request->query('response_type', ''));
        $state               = $request->query('state');
        $nonce               = $request->query('nonce');
        $scopeRaw            = $request->query('scope', 'openid profile email school');
        $codeChallenge       = $request->query('code_challenge');
        $codeChallengeMethod = $request->query('code_challenge_method');
        $prompt              = $request->query('prompt');

        // 1. Validasi client_id & redirect_uri dulu — JANGAN pernah redirect jika keduanya tidak valid (RFC 6749 §4.1.2.1)
        if ($clientId === '' || $redirectUri === '') {
            return $this->renderError('Permintaan SSO tidak valid', 'Parameter client_id dan redirect_uri wajib disertakan.');
        }

        $client = OAuthClient::where('client_id', $clientId)->first();
        if (!$client || !$client->is_active) {
            return $this->renderError('Aplikasi tidak ditemukan atau nonaktif', 'Aplikasi klien SSO tidak terdaftar atau sedang dinonaktifkan oleh administrator.');
        }

        if (!$client->hasValidRedirectUri($redirectUri)) {
            return $this->renderError('Redirect URI tidak diizinkan', 'URL callback yang dikirim tidak cocok dengan daftar Redirect URI terdaftar untuk aplikasi ini.');
        }

        // 2. Validasi response_type & PKCE — boleh redirect error ke redirect_uri yang sudah terverifikasi
        if ($responseType !== 'code') {
            return $this->redirectWithError($redirectUri, 'unsupported_response_type', 'Hanya response_type=code yang didukung.', $state);
        }

        if (!$client->is_confidential && empty($codeChallenge)) {
            return $this->redirectWithError($redirectUri, 'invalid_request', 'Public client wajib menggunakan PKCE (code_challenge).', $state);
        }

        if ($codeChallenge !== null && $codeChallenge !== '') {
            $method = $codeChallengeMethod ?: 'plain';
            if (!in_array($method, ['S256', 'plain'], true)) {
                return $this->redirectWithError($redirectUri, 'invalid_request', 'code_challenge_method hanya mendukung S256 atau plain.', $state);
            }
            $codeChallengeMethod = $method;
        } else {
            $codeChallenge       = null;
            $codeChallengeMethod = null;
        }

        // 3. Cek apakah user sudah login di portal sekolah
        if (!Auth::check() || $prompt === 'login') {
            if ($prompt === 'none') {
                return $this->redirectWithError($redirectUri, 'login_required', 'Pengguna belum masuk.', $state);
            }

            // Jika prompt=login, arahkan ke halaman login dengan menghapus prompt=login pada intended URL
            $intendedUrl = $request->fullUrl();
            if ($prompt === 'login') {
                $params = $request->query();
                unset($params['prompt']);
                $intendedUrl = $request->url() . '?' . http_build_query($params);
                Auth::logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }

            redirect()->setIntendedUrl($intendedUrl);
            session([
                'oauth_login_client' => [
                    'name'        => $client->name,
                    'description' => $client->description,
                ],
            ]);
            session()->flash('redirect_message', "Masuk dengan akun sekolah Anda untuk melanjutkan ke {$client->name}.");

            return redirect()->route('login');
        }

        /** @var User $user */
        $user = Auth::user();

        // 4. Pastikan akun masih aktif
        if (!$user->is_active) {
            Auth::logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return $this->redirectWithError($redirectUri, 'access_denied', 'Akun pengguna tidak aktif.', $state);
        }

        // 5. Cek apakah role user diizinkan mengakses aplikasi ini
        if (!$client->allowsUser($user)) {
            return $this->renderError(
                'Akses Ditolak',
                "Akun Anda tidak memiliki peran (role) yang diizinkan untuk masuk ke {$client->name}.",
                $this->buildCallbackUrl($redirectUri, array_filter([
                    'error'             => 'access_denied',
                    'error_description' => 'Role pengguna tidak diizinkan untuk aplikasi ini.',
                    'state'             => $state,
                ], fn ($v) => $v !== null && $v !== ''))
            );
        }

        $scopes = $this->oidc->normalizeScopes($scopeRaw, $client->scopes);

        // 6. Jika auto_approve aktif dan tidak ada prompt=consent → langsung terbitkan code
        if ($client->auto_approve && $prompt !== 'consent') {
            return $this->issueCodeAndRedirect(
                $client,
                $user,
                $redirectUri,
                $scopes,
                $state,
                $nonce,
                $codeChallenge,
                $codeChallengeMethod
            );
        }

        // 7. Tampilkan halaman persetujuan (consent) dan simpan detail request di session
        $consentToken = Str::random(40);
        $request->session()->put("oauth_consent.{$consentToken}", [
            'client_id'             => $client->id,
            'redirect_uri'          => $redirectUri,
            'scopes'                => $scopes,
            'state'                 => $state,
            'nonce'                 => $nonce,
            'code_challenge'        => $codeChallenge,
            'code_challenge_method' => $codeChallengeMethod,
            'created_at'            => time(),
        ]);

        $scopeList = array_map(fn (string $s) => [
            'code'        => $s,
            'description' => OidcService::SCOPE_DESCRIPTIONS[$s] ?? $s,
        ], $scopes);

        return Inertia::render('Auth/OAuthConsent', [
            'consentToken' => $consentToken,
            'client'       => [
                'name'        => $client->name,
                'description' => $client->description,
            ],
            'scopes' => $scopeList,
            'user'   => [
                'name'       => $user->name,
                'email'      => $user->email,
                'avatar_url' => $user->avatar_url,
                'roles'      => $user->getRoleNames()->values()->all(),
            ],
        ]);
    }

    /**
     * POST /oauth/authorize
     * Memproses keputusan user dari layar Consent (Izinkan / Tolak).
     */
    public function approve(Request $request)
    {
        $data = $request->validate([
            'consent_token' => 'required|string',
            'decision'      => 'required|in:approve,deny',
        ]);

        $sessionKey = "oauth_consent.{$data['consent_token']}";
        $payload    = $request->session()->pull($sessionKey);

        if (!$payload || (time() - ($payload['created_at'] ?? 0)) > 600) {
            return $this->renderError('Sesi Persetujuan Kadaluwarsa', 'Silakan ulangi proses login dari aplikasi asal.');
        }

        $client = OAuthClient::find($payload['client_id']);
        if (!$client || !$client->is_active || !$client->hasValidRedirectUri($payload['redirect_uri'])) {
            return $this->renderError('Aplikasi tidak valid', 'Aplikasi klien SSO tidak tersedia atau telah diubah.');
        }

        if ($data['decision'] !== 'approve') {
            return $this->redirectWithError(
                $payload['redirect_uri'],
                'access_denied',
                'Pengguna menolak permintaan akses.',
                $payload['state'] ?? null
            );
        }

        /** @var User $user */
        $user = $request->user();
        if (!$user || !$user->is_active || !$client->allowsUser($user)) {
            return $this->redirectWithError(
                $payload['redirect_uri'],
                'access_denied',
                'Akses ditolak.',
                $payload['state'] ?? null
            );
        }

        return $this->issueCodeAndRedirect(
            $client,
            $user,
            $payload['redirect_uri'],
            $payload['scopes'],
            $payload['state'] ?? null,
            $payload['nonce'] ?? null,
            $payload['code_challenge'] ?? null,
            $payload['code_challenge_method'] ?? null
        );
    }

    /**
     * POST /oauth/token
     * Menukar authorization code menjadi access_token + id_token (JWT RS256).
     */
    public function token(Request $request): JsonResponse
    {
        $grantType = (string) $request->input('grant_type', '');
        if ($grantType !== 'authorization_code') {
            return $this->tokenError('unsupported_grant_type', 'Hanya grant_type=authorization_code yang didukung.');
        }

        // Ambil client credentials dari HTTP Basic Auth atau request body (client_secret_post)
        [$clientId, $clientSecret] = $this->extractClientCredentials($request);

        if ($clientId === '') {
            return $this->tokenError('invalid_client', 'Parameter client_id wajib disertakan.', 401);
        }

        $client = OAuthClient::where('client_id', $clientId)->first();
        if (!$client || !$client->is_active) {
            return $this->tokenError('invalid_client', 'Client tidak ditemukan atau nonaktif.', 401);
        }

        if ($client->is_confidential && !$client->verifySecret($clientSecret)) {
            return $this->tokenError('invalid_client', 'Kredensial client_secret tidak valid.', 401);
        }

        $plainCode    = (string) $request->input('code', '');
        $redirectUri  = trim((string) $request->input('redirect_uri', ''));
        $codeVerifier = $request->input('code_verifier');

        if ($plainCode === '' || $redirectUri === '') {
            return $this->tokenError('invalid_request', 'Parameter code dan redirect_uri wajib disertakan.');
        }

        $codeHash = hash('sha256', $plainCode);

        $authCode = DB::transaction(function () use ($codeHash) {
            $record = OAuthAuthorizationCode::where('code_hash', $codeHash)->lockForUpdate()->first();
            if (!$record || $record->isUsed() || $record->isExpired()) {
                return null;
            }
            $record->used_at = now();
            $record->save();
            return $record;
        });

        if (!$authCode) {
            return $this->tokenError('invalid_grant', 'Authorization code tidak valid, sudah digunakan, atau telah kadaluwarsa.');
        }

        if ((int) $authCode->oauth_client_id !== (int) $client->id) {
            return $this->tokenError('invalid_grant', 'Authorization code bukan milik client ini.');
        }

        if (!hash_equals(trim($authCode->redirect_uri), $redirectUri)) {
            return $this->tokenError('invalid_grant', 'redirect_uri tidak cocok dengan permintaan otorisasi awal.');
        }

        // Validasi PKCE jika code_challenge disertakan saat authorize
        if ($authCode->code_challenge !== null) {
            if (!is_string($codeVerifier) || $codeVerifier === '') {
                return $this->tokenError('invalid_grant', 'Parameter code_verifier wajib disertakan untuk PKCE.');
            }
            if (!$this->oidc->verifyPkce($codeVerifier, $authCode->code_challenge, $authCode->code_challenge_method)) {
                return $this->tokenError('invalid_grant', 'Verifikasi PKCE (code_verifier) gagal.');
            }
        }

        $user = User::find($authCode->user_id);
        if (!$user || !$user->is_active || !$client->allowsUser($user)) {
            return $this->tokenError('invalid_grant', 'Pengguna tidak aktif atau tidak lagi memiliki akses.');
        }

        // Terbitkan access_token
        $plainAccessToken = Str::random(80);
        $scopes           = $authCode->scopes ?? ['openid'];

        OAuthAccessToken::create([
            'token_hash'      => hash('sha256', $plainAccessToken),
            'oauth_client_id' => $client->id,
            'user_id'         => $user->id,
            'scopes'          => $scopes,
            'expires_at'      => now()->addSeconds(OidcService::TOKEN_TTL_SECONDS),
        ]);

        $client->forceFill(['last_used_at' => now()])->save();

        // Bersihkan code kadaluwarsa secara berkala (ringan)
        OAuthAuthorizationCode::where('expires_at', '<', now()->subHour())->delete();

        $response = [
            'token_type'   => 'Bearer',
            'expires_in'   => OidcService::TOKEN_TTL_SECONDS,
            'access_token' => $plainAccessToken,
            'scope'        => implode(' ', $scopes),
        ];

        // Terbitkan OIDC id_token (JWT RS256) jika scope openid diminta
        if (in_array('openid', $scopes, true)) {
            $response['id_token'] = $this->oidc->signIdToken(
                $user,
                $client,
                $scopes,
                $authCode->nonce,
                $plainAccessToken,
                $request,
                OidcService::TOKEN_TTL_SECONDS
            );
        }

        return response()
            ->json($response)
            ->header('Cache-Control', 'no-store')
            ->header('Pragma', 'no-cache');
    }

    /**
     * GET|POST /api/oauth/userinfo
     * OIDC UserInfo Endpoint (Bearer access_token).
     */
    public function userinfo(Request $request): JsonResponse
    {
        $bearer = $request->bearerToken() ?: (string) $request->input('access_token', '');
        if ($bearer === '') {
            return response()->json([
                'error'             => 'invalid_token',
                'error_description' => 'Access token tidak ditemukan.',
            ], 401)->header('WWW-Authenticate', 'Bearer error="invalid_token"');
        }

        $token = OAuthAccessToken::with(['client', 'user'])
            ->where('token_hash', hash('sha256', $bearer))
            ->first();

        if (!$token || !$token->isValid() || !$token->client || !$token->client->is_active) {
            return response()->json([
                'error'             => 'invalid_token',
                'error_description' => 'Access token tidak valid, dicabut, atau sudah kadaluwarsa.',
            ], 401)->header('WWW-Authenticate', 'Bearer error="invalid_token"');
        }

        $user = $token->user;
        if (!$user || !$user->is_active || !$token->client->allowsUser($user)) {
            return response()->json([
                'error'             => 'invalid_token',
                'error_description' => 'Akun pengguna tidak aktif.',
            ], 401)->header('WWW-Authenticate', 'Bearer error="invalid_token"');
        }

        $token->forceFill(['last_used_at' => now()])->save();

        return response()
            ->json($this->oidc->buildUserClaims($user, $token->scopes ?? OidcService::SUPPORTED_SCOPES))
            ->header('Cache-Control', 'no-store');
    }

    /**
     * GET|POST /oauth/logout
     * Single Logout (SLO): keluar dari master-school, cabut token aktif, dan
     * keluarkan seluruh aplikasi klien SSO yang terhubung sebelum kembali.
     */
    public function logout(Request $request)
    {
        $clientId = trim((string) $request->input('client_id', ''));
        $postLogoutRedirectUri = trim((string) $request->input('post_logout_redirect_uri', ''));
        $sessionClients = $request->hasSession() ? (array) $request->session()->get('oauth_session_clients', []) : [];

        if ($user = $request->user()) {
            OAuthAccessToken::where('user_id', $user->id)
                ->whereNull('revoked_at')
                ->update(['revoked_at' => now()]);
            OAuthAuthorizationCode::where('user_id', $user->id)
                ->whereNull('used_at')
                ->delete();
        }

        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        $finalUrl = route('login');
        if ($postLogoutRedirectUri !== '') {
            $client = $clientId !== ''
                ? OAuthClient::where('client_id', $clientId)->where('is_active', true)->first()
                : OAuthClient::where('is_active', true)->get()->first(fn ($c) => $c->hasAllowedOriginOrRedirectUri($postLogoutRedirectUri));

            if ($client && $client->hasAllowedOriginOrRedirectUri($postLogoutRedirectUri)) {
                $finalUrl = $postLogoutRedirectUri;
            }
        }

        $otherLogoutUrls = $this->collectClientLogoutUrls($sessionClients, $clientId ?: null);
        $target = $this->oidc->buildChainedLogoutUrl($otherLogoutUrls, $finalUrl);

        return Inertia::location($target);
    }

    /**
     * @param  array<string, string>  $sessionClients
     * @return string[]
     */
    private function collectClientLogoutUrls(array $sessionClients, ?string $exceptClientId = null): array
    {
        $urls = [];

        foreach ($sessionClients as $cid => $url) {
            if ($exceptClientId !== null && hash_equals($exceptClientId, (string) $cid)) {
                continue;
            }
            if (is_string($url) && $url !== '') {
                $urls[$cid] = $url;
            }
        }

        OAuthClient::where('is_active', true)
            ->whereNotNull('logout_uri')
            ->get(['client_id', 'logout_uri'])
            ->each(function (OAuthClient $client) use (&$urls, $exceptClientId) {
                if ($exceptClientId !== null && hash_equals($exceptClientId, $client->client_id)) {
                    return;
                }
                $uri = trim((string) $client->logout_uri);
                if ($uri !== '') {
                    $urls[$client->client_id] = $uri;
                }
            });

        return array_values($urls);
    }

    private function issueCodeAndRedirect(
        OAuthClient $client,
        User $user,
        string $redirectUri,
        array $scopes,
        ?string $state,
        ?string $nonce,
        ?string $codeChallenge,
        ?string $codeChallengeMethod
    ) {
        $plainCode = Str::random(64);

        OAuthAuthorizationCode::create([
            'code_hash'             => hash('sha256', $plainCode),
            'oauth_client_id'       => $client->id,
            'user_id'               => $user->id,
            'redirect_uri'          => $redirectUri,
            'scopes'                => $scopes,
            'nonce'                 => $nonce,
            'code_challenge'        => $codeChallenge,
            'code_challenge_method' => $codeChallengeMethod,
            'expires_at'            => now()->addSeconds(OidcService::CODE_TTL_SECONDS),
        ]);

        // Catat endpoint logout klien yang dipakai di sesi browser ini untuk Single Logout
        if (request()->hasSession()) {
            $sessionClients = (array) request()->session()->get('oauth_session_clients', []);
            $derivedLogout = $client->logout_uri;
            if (! $derivedLogout && str_ends_with(rtrim($redirectUri, '/'), '/auth/sso/callback')) {
                $derivedLogout = preg_replace('#/auth/sso/callback$#', '/auth/sso/logout', rtrim($redirectUri, '/'));
            }
            if ($derivedLogout) {
                $sessionClients[$client->client_id] = $derivedLogout;
                request()->session()->put('oauth_session_clients', $sessionClients);
            }
        }

        $params = ['code' => $plainCode];
        if ($state !== null && $state !== '') {
            $params['state'] = $state;
        }

        // Inertia::location() mengembalikan 409 X-Inertia-Location bila berasal dari XHR post-login,
        // atau 302 Redirect biasa bila dari navigasi browser langsung.
        return Inertia::location($this->buildCallbackUrl($redirectUri, $params));
    }

    private function redirectWithError(string $redirectUri, string $error, string $description, ?string $state = null)
    {
        $params = [
            'error'             => $error,
            'error_description' => $description,
        ];
        if ($state !== null && $state !== '') {
            $params['state'] = $state;
        }

        return Inertia::location($this->buildCallbackUrl($redirectUri, $params));
    }

    private function buildCallbackUrl(string $redirectUri, array $params): string
    {
        $separator = str_contains($redirectUri, '?') ? '&' : '?';

        return $redirectUri . $separator . http_build_query($params);
    }

    private function renderError(string $title, string $message, ?string $backUrl = null)
    {
        return Inertia::render('Auth/OAuthError', [
            'title'   => $title,
            'message' => $message,
            'backUrl' => $backUrl,
        ]);
    }

    private function extractClientCredentials(Request $request): array
    {
        $authHeader = (string) $request->header('Authorization', '');
        if (str_starts_with($authHeader, 'Basic ')) {
            $decoded = base64_decode(substr($authHeader, 6), true);
            if ($decoded !== false && str_contains($decoded, ':')) {
                [$id, $secret] = explode(':', $decoded, 2);
                return [urldecode($id), urldecode($secret)];
            }
        }

        return [
            trim((string) $request->input('client_id', '')),
            (string) $request->input('client_secret', ''),
        ];
    }

    private function tokenError(string $error, string $description, int $status = 400): JsonResponse
    {
        return response()->json([
            'error'             => $error,
            'error_description' => $description,
        ], $status)->header('Cache-Control', 'no-store');
    }
}
