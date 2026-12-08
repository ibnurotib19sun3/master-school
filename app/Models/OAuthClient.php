<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Hash;

class OAuthClient extends Model
{
    protected $table = 'oauth_clients';

    protected $fillable = [
        'name',
        'description',
        'client_id',
        'client_secret_hash',
        'redirect_uris',
        'logout_uri',
        'allowed_roles',
        'scopes',
        'is_confidential',
        'auto_approve',
        'is_active',
        'created_by',
        'last_used_at',
    ];

    protected $hidden = [
        'client_secret_hash',
    ];

    protected function casts(): array
    {
        return [
            'redirect_uris'   => 'array',
            'allowed_roles'   => 'array',
            'scopes'          => 'array',
            'is_confidential' => 'boolean',
            'auto_approve'    => 'boolean',
            'is_active'       => 'boolean',
            'last_used_at'    => 'datetime',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function authorizationCodes(): HasMany
    {
        return $this->hasMany(OAuthAuthorizationCode::class, 'oauth_client_id');
    }

    public function accessTokens(): HasMany
    {
        return $this->hasMany(OAuthAccessToken::class, 'oauth_client_id');
    }

    public function verifySecret(?string $plainSecret): bool
    {
        if (!$this->is_confidential) {
            return true;
        }
        if (!$plainSecret || !$this->client_secret_hash) {
            return false;
        }

        return Hash::check($plainSecret, $this->client_secret_hash);
    }

    public function hasValidRedirectUri(string $uri): bool
    {
        $allowed = $this->redirect_uris ?? [];
        foreach ($allowed as $candidate) {
            if (hash_equals(trim((string) $candidate), trim($uri))) {
                return true;
            }
        }

        return false;
    }

    public function hasAllowedOriginOrRedirectUri(string $uri): bool
    {
        if ($this->hasValidRedirectUri($uri)) {
            return true;
        }

        $targetOrigin = self::originOf($uri);
        if (! $targetOrigin) {
            return false;
        }

        $candidates = $this->redirect_uris ?? [];
        if ($this->logout_uri) {
            $candidates[] = $this->logout_uri;
        }

        foreach ($candidates as $candidate) {
            $origin = self::originOf((string) $candidate);
            if ($origin && hash_equals($origin, $targetOrigin)) {
                return true;
            }
        }

        return false;
    }

    public static function originOf(string $url): ?string
    {
        $parts = parse_url(trim($url));
        if (! is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
            return null;
        }

        $origin = strtolower($parts['scheme']).'://'.strtolower($parts['host']);
        if (! empty($parts['port'])) {
            $origin .= ':'.$parts['port'];
        }

        return $origin;
    }

    public function allowsUser(User $user): bool
    {
        $allowedRoles = array_values(array_filter($this->allowed_roles ?? []));
        if (empty($allowedRoles)) {
            return true;
        }

        return $user->hasAnyRole($allowedRoles);
    }
}
