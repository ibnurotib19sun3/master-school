<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\OAuthAccessToken;
use App\Models\OAuthClient;
use App\Services\OidcService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Spatie\Permission\Models\Role;

class SsoClientController extends Controller
{
    public function __construct(
        private readonly OidcService $oidc
    ) {}

    public function index(Request $request)
    {
        // Pastikan kunci RSA OIDC siap sehingga discovery & JWKS langsung berfungsi
        $this->oidc->ensureKeysExist();

        $clients = OAuthClient::with('creator:id,name')
            ->withCount([
                'accessTokens as active_tokens_count' => fn ($q) => $q->whereNull('revoked_at')->where('expires_at', '>', now()),
            ])
            ->latest()
            ->get();

        $roles = Role::orderBy('name')->pluck('name')->values()->all();

        return Inertia::render('Admin/SsoClient/Index', [
            'clients'       => $clients,
            'roles'         => $roles,
            'issuer'        => $this->oidc->issuer($request),
            'discoveryUrl'  => $this->oidc->issuer($request) . '/.well-known/openid-configuration',
            'jwksUrl'       => $this->oidc->issuer($request) . '/.well-known/jwks.json',
            'authorizeUrl'  => $this->oidc->issuer($request) . '/oauth/authorize',
            'tokenUrl'      => $this->oidc->issuer($request) . '/oauth/token',
            'userinfoUrl'   => $this->oidc->issuer($request) . '/api/oauth/userinfo',
            'keyId'         => $this->oidc->getKeyId(),
        ]);
    }

    public function store(Request $request)
    {
        $data = $this->validateClient($request);

        $clientId    = 'sso_' . Str::lower(Str::random(24));
        $plainSecret = $data['is_confidential'] ? Str::random(48) : null;

        $client = OAuthClient::create([
            'name'               => $data['name'],
            'description'        => $data['description'],
            'client_id'          => $clientId,
            'client_secret_hash' => $plainSecret ? Hash::make($plainSecret) : null,
            'redirect_uris'      => $data['redirect_uris'],
            'logout_uri'         => $data['logout_uri'],
            'allowed_roles'      => !empty($data['allowed_roles']) ? $data['allowed_roles'] : null,
            'scopes'             => OidcService::SUPPORTED_SCOPES,
            'is_confidential'    => $data['is_confidential'],
            'auto_approve'       => $data['auto_approve'],
            'is_active'          => $data['is_active'],
            'created_by'         => $request->user()->id,
        ]);

        return back()->with([
            'success'         => "Aplikasi SSO \"{$client->name}\" berhasil ditambahkan.",
            'sso_credentials' => [
                'name'          => $client->name,
                'client_id'     => $client->client_id,
                'client_secret' => $plainSecret,
                'action'        => 'created',
            ],
        ]);
    }

    public function update(Request $request, OAuthClient $ssoClient)
    {
        $data = $this->validateClient($request);

        $updates = [
            'name'            => $data['name'],
            'description'     => $data['description'],
            'redirect_uris'   => $data['redirect_uris'],
            'logout_uri'      => $data['logout_uri'],
            'allowed_roles'   => !empty($data['allowed_roles']) ? $data['allowed_roles'] : null,
            'is_confidential' => $data['is_confidential'],
            'auto_approve'    => $data['auto_approve'],
            'is_active'       => $data['is_active'],
        ];

        $plainSecret = null;
        // Jika berubah dari public ke confidential dan belum punya secret, buat otomatis
        if ($data['is_confidential'] && !$ssoClient->client_secret_hash) {
            $plainSecret                   = Str::random(48);
            $updates['client_secret_hash'] = Hash::make($plainSecret);
        } elseif (!$data['is_confidential']) {
            $updates['client_secret_hash'] = null;
        }

        $ssoClient->update($updates);

        $flash = ['success' => "Pengaturan SSO \"{$ssoClient->name}\" berhasil diperbarui."];
        if ($plainSecret) {
            $flash['sso_credentials'] = [
                'name'          => $ssoClient->name,
                'client_id'     => $ssoClient->client_id,
                'client_secret' => $plainSecret,
                'action'        => 'rotated',
            ];
        }

        return back()->with($flash);
    }

    public function regenerateSecret(OAuthClient $ssoClient)
    {
        $plainSecret = Str::random(48);
        $ssoClient->update([
            'is_confidential'    => true,
            'client_secret_hash' => Hash::make($plainSecret),
        ]);

        return back()->with([
            'success'         => "Client Secret baru untuk \"{$ssoClient->name}\" berhasil dibuat.",
            'sso_credentials' => [
                'name'          => $ssoClient->name,
                'client_id'     => $ssoClient->client_id,
                'client_secret' => $plainSecret,
                'action'        => 'rotated',
            ],
        ]);
    }

    public function revokeTokens(OAuthClient $ssoClient)
    {
        $count = OAuthAccessToken::where('oauth_client_id', $ssoClient->id)
            ->whereNull('revoked_at')
            ->update(['revoked_at' => now()]);

        return back()->with('success', "{$count} token aktif milik \"{$ssoClient->name}\" berhasil dicabut.");
    }

    public function destroy(OAuthClient $ssoClient)
    {
        $name = $ssoClient->name;
        $ssoClient->delete();

        return back()->with('success', "Aplikasi SSO \"{$name}\" berhasil dihapus.");
    }

    private function validateClient(Request $request): array
    {
        $validated = $request->validate([
            'name'            => 'required|string|max:120',
            'description'     => 'nullable|string|max:255',
            'redirect_uris'   => 'required|string',
            'logout_uri'      => 'nullable|url:http,https|max:500',
            'allowed_roles'   => 'nullable|array',
            'allowed_roles.*' => 'string|exists:roles,name',
            'is_confidential' => 'boolean',
            'auto_approve'    => 'boolean',
            'is_active'       => 'boolean',
        ], [
            'name.required'          => 'Nama aplikasi wajib diisi.',
            'redirect_uris.required' => 'Minimal 1 Redirect URI callback wajib diisi.',
        ]);

        // Parse newline/comma separated Redirect URIs dan validasi format URL-nya
        $uris = collect(preg_split('/[\r\n,]+/', $validated['redirect_uris']))
            ->map(fn ($u) => trim($u))
            ->filter()
            ->unique()
            ->values();

        if ($uris->isEmpty()) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'redirect_uris' => 'Minimal 1 Redirect URI wajib diisi.',
            ]);
        }

        foreach ($uris as $uri) {
            if (!filter_var($uri, FILTER_VALIDATE_URL)) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'redirect_uris' => "Format URL tidak valid: {$uri}",
                ]);
            }
        }

        return [
            'name'            => $validated['name'],
            'description'     => $validated['description'] ?? null,
            'redirect_uris'   => $uris->all(),
            'logout_uri'      => filled($validated['logout_uri'] ?? null) ? trim((string) $validated['logout_uri']) : null,
            'allowed_roles'   => array_values(array_unique($validated['allowed_roles'] ?? [])),
            'is_confidential' => $request->boolean('is_confidential', true),
            'auto_approve'    => $request->boolean('auto_approve', true),
            'is_active'       => $request->boolean('is_active', true),
        ];
    }
}
