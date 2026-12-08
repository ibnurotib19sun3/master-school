<?php

namespace Tests\Feature;

use App\Models\OAuthClient;
use App\Models\User;
use App\Services\OidcService;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class OAuthSsoTest extends TestCase
{
    public function test_oidc_discovery_and_jwks_endpoints_work(): void
    {
        $discovery = $this->getJson('/.well-known/openid-configuration');
        $discovery->assertOk()
            ->assertJsonStructure([
                'issuer',
                'authorization_endpoint',
                'token_endpoint',
                'userinfo_endpoint',
                'end_session_endpoint',
                'jwks_uri',
                'response_types_supported',
                'id_token_signing_alg_values_supported',
                'scopes_supported',
                'code_challenge_methods_supported',
            ])
            ->assertJsonFragment(['RS256']);

        $jwks = $this->getJson('/.well-known/jwks.json');
        $jwks->assertOk()
            ->assertJsonStructure([
                'keys' => [
                    ['kty', 'use', 'alg', 'kid', 'n', 'e'],
                ],
            ]);
    }
}
