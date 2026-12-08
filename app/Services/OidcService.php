<?php

namespace App\Services;

use App\Models\OAuthClient;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use RuntimeException;

class OidcService
{
    public const SUPPORTED_SCOPES = ['openid', 'profile', 'email', 'school'];

    public const SCOPE_DESCRIPTIONS = [
        'openid'  => 'Mengidentifikasi akun sekolah Anda (ID pengguna unik)',
        'profile' => 'Membaca nama lengkap, username, foto profil, dan status aktif',
        'email'   => 'Membaca alamat email akun Anda',
        'school'  => 'Membaca peran (role), NIP/NIS/NISN, jurusan, dan rombel (kelas)',
    ];

    public const CODE_TTL_SECONDS  = 300;  // 5 menit
    public const TOKEN_TTL_SECONDS = 3600; // 1 jam

    public function issuer(?Request $request = null): string
    {
        if ($request) {
            return rtrim($request->getSchemeAndHttpHost(), '/');
        }

        return rtrim((string) config('app.url'), '/');
    }

    public function privateKeyPath(): string
    {
        return storage_path('app/oauth/private.key');
    }

    public function publicKeyPath(): string
    {
        return storage_path('app/oauth/public.key');
    }

    public function hasKeys(): bool
    {
        return File::exists($this->privateKeyPath()) && File::exists($this->publicKeyPath());
    }

    /**
     * Generate RSA 2048-bit keypair (RS256) untuk penandatanganan OIDC id_token & JWKS.
     * Menangani deteksi openssl.cnf secara otomatis pada lingkungan Windows (Laragon/XAMPP).
     */
    public function ensureKeysExist(bool $force = false): void
    {
        if (!$force && $this->hasKeys()) {
            return;
        }

        $dir = dirname($this->privateKeyPath());
        if (!File::isDirectory($dir)) {
            File::makeDirectory($dir, 0700, true);
        }

        $config = [
            'private_key_bits' => 2048,
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
        ];

        $resource = @openssl_pkey_new($config);

        // Fallback untuk Windows jika OPENSSL_CONF belum diset di environment
        if (!$resource) {
            $cnfPath = $this->findOpenSslConfig();
            if ($cnfPath) {
                $config['config'] = $cnfPath;
                $resource = @openssl_pkey_new($config);
            }
        }

        if (!$resource) {
            throw new RuntimeException('Gagal membuat kunci RSA OpenSSL untuk OIDC: ' . (openssl_error_string() ?: 'unknown error'));
        }

        $privateKeyPem = '';
        $exported = @openssl_pkey_export($resource, $privateKeyPem, null, $config);
        if (!$exported || empty($privateKeyPem)) {
            throw new RuntimeException('Gagal mengekspor private key RSA OpenSSL: ' . (openssl_error_string() ?: 'unknown error'));
        }

        $details = openssl_pkey_get_details($resource);
        if (!$details || empty($details['key'])) {
            throw new RuntimeException('Gagal membaca public key RSA OpenSSL.');
        }

        File::put($this->privateKeyPath(), $privateKeyPem);
        File::put($this->publicKeyPath(), $details['key']);

        @chmod($this->privateKeyPath(), 0600);
        @chmod($this->publicKeyPath(), 0644);
    }

    private function findOpenSslConfig(): ?string
    {
        $candidates = array_filter([
            getenv('OPENSSL_CONF') ?: null,
            dirname(PHP_BINARY) . DIRECTORY_SEPARATOR . 'extras' . DIRECTORY_SEPARATOR . 'ssl' . DIRECTORY_SEPARATOR . 'openssl.cnf',
            dirname(PHP_BINARY) . DIRECTORY_SEPARATOR . 'openssl.cnf',
            'C:\\laragon\\etc\\ssl\\openssl.cnf',
            'C:\\xampp\\apache\\conf\\openssl.cnf',
            '/etc/ssl/openssl.cnf',
            '/etc/pki/tls/openssl.cnf',
        ]);

        foreach ($candidates as $path) {
            if (is_file($path)) {
                return $path;
            }
        }

        return null;
    }

    public function getKeyId(): string
    {
        $this->ensureKeysExist();
        $publicPem = File::get($this->publicKeyPath());

        return $this->base64UrlEncode(substr(hash('sha256', trim($publicPem), true), 0, 16));
    }

    /**
     * Format RFC 7517 JSON Web Key Set (JWKS) untuk endpoint /.well-known/jwks.json
     */
    public function getJwks(): array
    {
        $this->ensureKeysExist();
        $publicPem = File::get($this->publicKeyPath());
        $pubKey    = openssl_pkey_get_public($publicPem);

        if (!$pubKey) {
            throw new RuntimeException('Public key OIDC tidak valid.');
        }

        $details = openssl_pkey_get_details($pubKey);
        if (!$details || empty($details['rsa'])) {
            throw new RuntimeException('Detail RSA public key tidak tersedia.');
        }

        return [
            'keys' => [
                [
                    'kty' => 'RSA',
                    'use' => 'sig',
                    'alg' => 'RS256',
                    'kid' => $this->getKeyId(),
                    'n'   => $this->base64UrlEncode($details['rsa']['n']),
                    'e'   => $this->base64UrlEncode($details['rsa']['e']),
                ],
            ],
        ];
    }

    /**
     * OpenID Connect Discovery 1.0 document (/.well-known/openid-configuration)
     */
    public function discoveryDocument(?Request $request = null): array
    {
        $issuer = $this->issuer($request);

        return [
            'issuer'                                => $issuer,
            'authorization_endpoint'                => $issuer . '/oauth/authorize',
            'token_endpoint'                        => $issuer . '/oauth/token',
            'userinfo_endpoint'                     => $issuer . '/api/oauth/userinfo',
            'end_session_endpoint'                  => $issuer . '/oauth/logout',
            'jwks_uri'                              => $issuer . '/.well-known/jwks.json',
            'response_types_supported'              => ['code'],
            'grant_types_supported'                 => ['authorization_code'],
            'subject_types_supported'               => ['public'],
            'id_token_signing_alg_values_supported' => ['RS256'],
            'scopes_supported'                      => self::SUPPORTED_SCOPES,
            'token_endpoint_auth_methods_supported' => ['client_secret_post', 'client_secret_basic', 'none'],
            'code_challenge_methods_supported'      => ['S256', 'plain'],
            'claims_supported'                      => [
                'sub', 'iss', 'aud', 'exp', 'iat', 'nonce', 'auth_time',
                'name', 'nama_lengkap', 'preferred_username', 'username',
                'email', 'email_verified', 'picture', 'phone_number',
                'gender', 'birthdate', 'is_active', 'roles', 'profile_type',
                'nip', 'nis', 'nisn', 'rombel', 'guru', 'siswa', 'tatausaha',
            ],
        ];
    }

    /**
     * Bangun claims user yang aman & lengkap (explicit allowlist — tanpa field sensitif).
     */
    public function buildUserClaims(User $user, array $scopes = self::SUPPORTED_SCOPES): array
    {
        $user->loadMissing([
            'roles',
            'guru',
            'tatausaha',
            'orangTua',
            'siswa.rombel.kelas',
            'siswa.rombel.jurusan',
            'siswa.rombel.tahunAjaran',
            'siswa.jurusan',
        ]);

        $claims = [
            'sub' => (string) $user->id,
        ];

        $hasProfile = in_array('profile', $scopes, true);
        $hasEmail   = in_array('email', $scopes, true);
        $hasSchool  = in_array('school', $scopes, true) || $hasProfile;

        if ($hasProfile) {
            $claims['name']               = $user->name;
            $claims['nama_lengkap']       = $this->resolveNamaLengkap($user);
            $claims['preferred_username'] = $user->username ?: $user->email;
            $claims['username']           = $user->username;
            $claims['picture']            = $user->avatar_url;
            $claims['phone_number']       = $user->phone;
            $claims['gender']             = $user->gender;
            $claims['birthdate']          = $user->tanggal_lahir?->format('Y-m-d');
            $claims['is_active']          = (bool) $user->is_active;
            $claims['updated_at']         = $user->updated_at?->timestamp;
        }

        if ($hasEmail) {
            $claims['email']          = $user->email;
            $claims['email_verified'] = $user->email_verified_at !== null;
        }

        if ($hasSchool) {
            $guru  = $user->guru;
            $siswa = $user->siswa;
            $tu    = $user->tatausaha;

            $profileType = 'user';
            if ($siswa) {
                $profileType = 'siswa';
            } elseif ($guru) {
                $profileType = 'guru';
            } elseif ($tu) {
                $profileType = 'tatausaha';
            } elseif ($user->orangTua) {
                $profileType = 'orang_tua';
            }

            $rombelData = null;
            if ($siswa && $siswa->rombel) {
                $rombel = $siswa->rombel;
                $rombelData = [
                    'id'           => $rombel->id,
                    'nama'         => $rombel->nama,
                    'tingkat'      => $rombel->kelas?->tingkat,
                    'kelas'        => $rombel->kelas?->nama,
                    'jenjang'      => $rombel->kelas?->jenjang,
                    'jurusan_id'   => $rombel->jurusan_id ?? $siswa->jurusan_id,
                    'jurusan'      => $rombel->jurusan?->nama ?? $siswa->jurusan?->nama,
                    'jurusan_kode' => $rombel->jurusan?->kode ?? $siswa->jurusan?->kode,
                    'tahun_ajaran' => $rombel->tahunAjaran?->nama,
                ];
            }

            $claims['roles']        = $user->getRoleNames()->values()->all();
            $claims['profile_type'] = $profileType;

            // Shortcut top-level agar aplikasi klien mudah mencocokkan NIP / NISN / Rombel
            $claims['nip']    = $guru?->nip ?? $tu?->nip ?? null;
            $claims['nis']    = $siswa?->nis ?? null;
            $claims['nisn']   = $siswa?->nisn ?? null;
            $claims['rombel'] = $rombelData;

            $claims['guru'] = $guru ? [
                'id'                 => $guru->id,
                'nip'                => $guru->nip,
                'nuptk'              => $guru->nuptk,
                'nama_lengkap'       => $guru->nama_lengkap,
                'status_kepegawaian' => $guru->status_kepegawaian,
                'jabatan'            => $guru->jabatan ?? [],
                'bidang_studi'       => $guru->bidang_studi ?? [],
                'is_aktif'           => (bool) $guru->is_aktif,
            ] : null;

            $claims['siswa'] = $siswa ? [
                'id'           => $siswa->id,
                'nis'          => $siswa->nis,
                'nisn'         => $siswa->nisn,
                'status_siswa' => $siswa->status_siswa,
                'rombel_id'    => $siswa->rombel_id,
                'rombel'       => $rombelData,
                'jurusan'      => $siswa->jurusan ? [
                    'id'   => $siswa->jurusan->id,
                    'kode' => $siswa->jurusan->kode,
                    'nama' => $siswa->jurusan->nama,
                ] : null,
            ] : null;

            $claims['tatausaha'] = $tu ? [
                'id'                 => $tu->id,
                'nip'                => $tu->nip,
                'nama_lengkap'       => $tu->nama_lengkap,
                'jabatan'            => $tu->jabatan,
                'status_kepegawaian' => $tu->status_kepegawaian,
                'is_aktif'           => (bool) $tu->is_aktif,
            ] : null;
        }

        return $claims;
    }

    /**
     * Buat dan tandatangani OIDC ID Token (JWT RS256).
     */
    public function signIdToken(
        User $user,
        OAuthClient $client,
        array $scopes,
        ?string $nonce = null,
        ?string $accessToken = null,
        ?Request $request = null,
        int $ttlSeconds = self::TOKEN_TTL_SECONDS
    ): string {
        $this->ensureKeysExist();

        $now = time();

        $header = [
            'alg' => 'RS256',
            'typ' => 'JWT',
            'kid' => $this->getKeyId(),
        ];

        $payload = array_merge(
            $this->buildUserClaims($user, $scopes),
            [
                'iss'       => $this->issuer($request),
                'aud'       => $client->client_id,
                'iat'       => $now,
                'exp'       => $now + $ttlSeconds,
                'auth_time' => $now,
            ]
        );

        if ($nonce !== null && $nonce !== '') {
            $payload['nonce'] = $nonce;
        }

        if ($accessToken !== null && $accessToken !== '') {
            // RFC / OIDC Core 1.0 §3.1.3.6: left-most half of SHA-256 hash of access_token
            $hash = hash('sha256', $accessToken, true);
            $payload['at_hash'] = $this->base64UrlEncode(substr($hash, 0, 16));
        }

        $headerEncoded  = $this->base64UrlEncode(json_encode($header, JSON_UNESCAPED_SLASHES));
        $payloadEncoded = $this->base64UrlEncode(json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        $signingInput   = $headerEncoded . '.' . $payloadEncoded;

        $privateKey = openssl_pkey_get_private(File::get($this->privateKeyPath()));
        if (!$privateKey) {
            throw new RuntimeException('Private key OIDC tidak valid.');
        }

        $signature = '';
        $ok = openssl_sign($signingInput, $signature, $privateKey, OPENSSL_ALGO_SHA256);
        if (!$ok) {
            throw new RuntimeException('Gagal menandatangani OIDC id_token.');
        }

        return $signingInput . '.' . $this->base64UrlEncode($signature);
    }

    public function verifyPkce(string $codeVerifier, string $codeChallenge, ?string $method): bool
    {
        $method = $method ?: 'plain';

        if ($method === 'S256') {
            $computed = $this->base64UrlEncode(hash('sha256', $codeVerifier, true));
            return hash_equals($codeChallenge, $computed);
        }

        if ($method === 'plain') {
            return hash_equals($codeChallenge, $codeVerifier);
        }

        return false;
    }

    public function normalizeScopes(?string $scopeString, ?array $allowedScopes = null): array
    {
        $allowed   = !empty($allowedScopes) ? $allowedScopes : self::SUPPORTED_SCOPES;
        $requested = array_values(array_filter(preg_split('/\s+/', trim((string) $scopeString))));

        if (empty($requested)) {
            return array_values(array_intersect(self::SUPPORTED_SCOPES, $allowed));
        }

        $filtered = array_values(array_unique(array_intersect($requested, $allowed)));

        return !empty($filtered) ? $filtered : ['openid'];
    }

    public function base64UrlEncode(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    /**
     * Build a top-level redirect chain across client logout endpoints ending at $finalUrl.
     *
     * @param  string[]  $logoutUrls
     */
    public function buildChainedLogoutUrl(array $logoutUrls, string $finalUrl): string
    {
        $unique = array_values(array_unique(array_filter(array_map(fn ($u) => trim((string) $u), $logoutUrls))));
        if (empty($unique)) {
            return $finalUrl;
        }

        $next = $finalUrl;
        foreach (array_reverse($unique) as $url) {
            $sep = str_contains($url, '?') ? '&' : '?';
            $next = $url . $sep . http_build_query(['next' => $next]);
        }

        return $next;
    }

    private function resolveNamaLengkap(User $user): string
    {
        if ($guru = $user->guru) {
            return $guru->nama_lengkap;
        }
        if ($tu = $user->tatausaha) {
            return $tu->nama_lengkap;
        }

        return $user->name;
    }
}
