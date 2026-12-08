<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OAuthAuthorizationCode extends Model
{
    protected $table = 'oauth_authorization_codes';

    protected $fillable = [
        'code_hash',
        'oauth_client_id',
        'user_id',
        'redirect_uri',
        'scopes',
        'nonce',
        'code_challenge',
        'code_challenge_method',
        'expires_at',
        'used_at',
    ];

    protected function casts(): array
    {
        return [
            'scopes'     => 'array',
            'expires_at' => 'datetime',
            'used_at'    => 'datetime',
        ];
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(OAuthClient::class, 'oauth_client_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function isExpired(): bool
    {
        return $this->expires_at->isPast();
    }

    public function isUsed(): bool
    {
        return $this->used_at !== null;
    }
}
