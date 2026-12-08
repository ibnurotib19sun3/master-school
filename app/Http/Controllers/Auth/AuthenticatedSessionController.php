<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\OAuthAuthorizationCode;
use App\Models\OAuthAccessToken;
use App\Models\OAuthClient;
use App\Models\PengaturanSekolah;
use App\Services\OidcService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;

class AuthenticatedSessionController extends Controller
{
    public function create(Request $request)
    {
        $intended  = (string) $request->session()->get('url.intended', '');
        $ssoClient = str_contains($intended, '/oauth/authorize')
            ? $request->session()->get('oauth_login_client')
            : null;

        if (!$ssoClient) {
            $request->session()->forget('oauth_login_client');
        }

        return Inertia::render('Auth/Login', [
            'ssoClient' => $ssoClient,
        ]);
    }

    public function store(Request $request)
    {
        $credentials = $request->validate([
            'email'    => 'required|email',
            'password' => 'required',
        ]);

        if (!Auth::attempt($credentials, $request->boolean('remember'))) {
            return back()->withErrors(['email' => 'Email atau password salah.'])->onlyInput('email');
        }

        $user = Auth::user();

        if (!$user->is_active) {
            Auth::logout();
            return back()->withErrors(['email' => 'Akun Anda tidak aktif. Hubungi administrator.'])->onlyInput('email');
        }

        if (!$user->hasRole('super_admin') && PengaturanSekolah::current()->is_maintenance) {
            Auth::logout();
            return back()->withErrors(['email' => 'Sistem sedang dalam pemeliharaan. Silakan coba lagi nanti.'])->onlyInput('email');
        }

        $request->session()->forget('oauth_login_client');
        $request->session()->regenerate();

        return redirect()->intended(route('dashboard'))
            ->with('login_success', Auth::user()->name);
    }

    public function destroy(Request $request, OidcService $oidc)
    {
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
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        $logoutUrls = [];
        foreach ($sessionClients as $cid => $url) {
            if (is_string($url) && $url !== '') {
                $logoutUrls[$cid] = $url;
            }
        }

        OAuthClient::where('is_active', true)
            ->whereNotNull('logout_uri')
            ->get(['client_id', 'logout_uri'])
            ->each(function (OAuthClient $client) use (&$logoutUrls) {
                $uri = trim((string) $client->logout_uri);
                if ($uri !== '') {
                    $logoutUrls[$client->client_id] = $uri;
                }
            });

        $urls = array_values($logoutUrls);
        if (! empty($urls)) {
            return Inertia::location($oidc->buildChainedLogoutUrl($urls, route('login')));
        }

        return redirect()->route('login');
    }
}
