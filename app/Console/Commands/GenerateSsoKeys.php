<?php

namespace App\Console\Commands;

use App\Services\OidcService;
use Illuminate\Console\Command;

class GenerateSsoKeys extends Command
{
    protected $signature   = 'sso:keys {--force : Buat ulang pasangan kunci RSA (token lama akan tidak valid)}';
    protected $description = 'Generate pasangan kunci RSA (RS256) untuk OAuth 2.0 / OpenID Connect SSO';

    public function handle(OidcService $oidc): int
    {
        $force = (bool) $this->option('force');

        if ($oidc->hasKeys() && !$force) {
            $this->info('Kunci RSA OIDC sudah tersedia:');
            $this->line('  Private: ' . $oidc->privateKeyPath());
            $this->line('  Public : ' . $oidc->publicKeyPath());
            $this->line('  Key ID : ' . $oidc->getKeyId());
            $this->line('Gunakan --force jika ingin memutar ulang (rotate) kunci.');
            return self::SUCCESS;
        }

        $oidc->ensureKeysExist($force);

        $this->info('Pasangan kunci RSA (RS256) OIDC berhasil dibuat:');
        $this->line('  Private: ' . $oidc->privateKeyPath());
        $this->line('  Public : ' . $oidc->publicKeyPath());
        $this->line('  Key ID : ' . $oidc->getKeyId());

        return self::SUCCESS;
    }
}
