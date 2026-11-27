<?php

namespace Kizlo\Tests\Auth;

use Firebase\JWT\JWT;
use Kizlo\Modules\Auth\AuthConfiguration;
use Kizlo\Modules\Auth\AuthModule;
use Kizlo\Modules\Auth\Identity;
use Kizlo\Modules\Auth\RoutePermissions;
use Kizlo\Modules\Settings\Auth\AuthSettings;
use Kizlo\Tests\TestCase;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/** Exercise every preset through WordPress dispatch, including signing-key lookup. */
final class ProviderAuthenticationTest extends TestCase
{
    private static array $keys = [];
    private array $config = [];
    private array $jwk = [];
    private string $signingKey = '';
    private int $fetches = 0;
    private mixed $previousServer;

    protected function setUp(): void
    {
        parent::setUp();
        wp_set_current_user(0);
        add_filter('pre_http_request', [$this, 'fetchKeys'], 10, 3);
        $this->previousServer = $GLOBALS['wp_rest_server'] ?? null;
        $GLOBALS['wp_rest_server'] = new WP_REST_Server();
        do_action('rest_api_init', $GLOBALS['wp_rest_server']);
        foreach (['public', 'authenticated', 'admin'] as $access) {
            register_rest_route('kizlo/v1', '/provider-test/' . $access, [
                'methods' => 'GET',
                'permission_callback' => static fn (WP_REST_Request $request) => RoutePermissions::check($request, $access),
                'callback' => static fn () => new WP_REST_Response(['accepted' => true]),
            ]);
        }
    }

    protected function tearDown(): void
    {
        remove_filter('pre_http_request', [$this, 'fetchKeys']);
        $GLOBALS['wp_rest_server'] = $this->previousServer;
        $this->clearKeys();
        parent::tearDown();
    }

    public function fetchKeys(mixed $response, array $args, string $url): array
    {
        self::assertSame($this->config['jwks_url'], $url);
        self::assertSame(0, $args['redirection']);
        $this->fetches++;
        return ['response' => ['code' => 200], 'body' => wp_json_encode(['keys' => [$this->jwk]])];
    }

    /** @dataProvider providers */
    public function test_valid_user_sessions_reach_user_routes_but_never_administrator_routes(string $provider, string $algorithm, string $source): void
    {
        $this->configure($provider, $algorithm, $source);
        $token = $this->token();
        $identity = AuthModule::identity($this->request('authenticated', $token));
        self::assertInstanceOf(Identity::class, $identity);
        self::assertSame($this->config['issuer'], $identity->issuer);
        self::assertSame('shopper@example.com', $identity->email);
        self::assertTrue($identity->emailVerified);
        self::assertSame(200, $this->dispatch('public', $token)->get_status());
        self::assertSame(200, $this->dispatch('authenticated', $token)->get_status());
        self::assertSame(401, $this->dispatch('admin', $token)->get_status());
        self::assertSame(0, get_current_user_id());
        self::assertSame($source === 'jwks' ? 1 : 0, $this->fetches);
    }

    /** @dataProvider providers */
    public function test_unverified_users_can_authenticate_without_creating_a_wordpress_customer(string $provider, string $algorithm, string $source): void
    {
        $this->configure($provider, $algorithm, $source);
        $before = count_users()['total_users'];
        $token = $this->token(['email_verified' => false]);
        self::assertSame(200, $this->dispatch('authenticated', $token)->get_status());
        $identity = AuthModule::identity($this->request('authenticated', $token));
        self::assertInstanceOf(Identity::class, $identity);
        self::assertFalse($identity->emailVerified);
        self::assertSame($before, count_users()['total_users']);
        self::assertSame(0, get_current_user_id());
    }

    /** @dataProvider invalidTokens */
    public function test_invalid_tokens_are_not_treated_as_guests_on_public_routes(string $provider, string $algorithm, string $source, string $case): void
    {
        $this->configure($provider, $algorithm, $source);
        $changes = match ($case) {
            'issuer' => ['iss' => 'https://attacker.example.com'],
            'expired' => ['exp' => time() - 120],
            'missing subject' => ['sub' => ''],
            'audience' => ['aud' => 'another-api'],
            'session' => match ($provider) {
                'clerk' => ['sts' => 'pending'],
                'kinde' => ['gty' => ['client_credentials']],
                'auth0' => ['sub' => 'application@clients'],
                'supabase' => ['role' => 'service_role'],
                default => ['tenant' => 'another-store'],
            },
            default => [],
        };
        $token = $this->token($changes);
        if ($case === 'tampered') {
            $parts = explode('.', $token);
            $signature = JWT::urlsafeB64Decode($parts[2]);
            $signature[0] = chr(ord($signature[0]) ^ 1);
            $parts[2] = JWT::urlsafeB64Encode($signature);
            $token = implode('.', $parts);
        }
        foreach (['public', 'authenticated', 'admin'] as $access) {
            $response = $this->dispatch($access, $token);
            self::assertSame(401, $response->get_status(), $access . ': ' . $case);
            self::assertSame('kizlo_invalid_token', $response->get_data()['code']);
        }
    }

    public static function providers(): array
    {
        return [
            'Clerk JWKS' => ['clerk', 'RS256', 'jwks'],
            'Kinde JWKS' => ['kinde', 'RS256', 'jwks'],
            'Auth0 JWKS' => ['auth0', 'RS256', 'jwks'],
            'Supabase RSA' => ['supabase', 'RS256', 'jwks'],
            'Supabase EC' => ['supabase', 'ES256', 'jwks'],
            'JWT JWKS' => ['custom', 'RS256', 'jwks'],
            'JWT RSA public key' => ['custom', 'RS256', 'public_key'],
            'JWT EC public key' => ['custom', 'ES256', 'public_key'],
            'JWT HS256' => ['custom', 'HS256', 'shared_secret'],
            'JWT HS384' => ['custom', 'HS384', 'shared_secret'],
            'JWT HS512' => ['custom', 'HS512', 'shared_secret'],
        ];
    }

    public static function invalidTokens(): array
    {
        $cases = [];
        foreach (self::providers() as $name => $config) {
            foreach (['issuer', 'expired', 'missing subject', 'tampered', 'session', 'audience'] as $case) {
                if ($config[0] === 'clerk' && $case === 'audience') continue; // Clerk pins authorized parties rather than requiring an audience.
                $cases[$name . ': ' . $case] = [...$config, $case];
            }
        }
        return $cases;
    }

    private function configure(string $provider, string $algorithm, string $source): void
    {
        if ($source === 'shared_secret') {
            $this->signingKey = str_repeat('s', 64);
            $publicKey = '';
        } else {
            if (!isset(self::$keys[$algorithm])) {
                $key = openssl_pkey_new($algorithm === 'ES256'
                    ? ['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']
                    : ['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
                openssl_pkey_export($key, $private);
                self::$keys[$algorithm] = [$private, openssl_pkey_get_details($key)];
            }
            [$this->signingKey, $details] = self::$keys[$algorithm];
            $publicKey = $details['key'];
            $this->jwk = $algorithm === 'ES256'
                ? ['kty' => 'EC', 'crv' => 'P-256', 'x' => JWT::urlsafeB64Encode(str_pad($details['ec']['x'], 32, "\0", STR_PAD_LEFT)), 'y' => JWT::urlsafeB64Encode(str_pad($details['ec']['y'], 32, "\0", STR_PAD_LEFT))]
                : ['kty' => 'RSA', 'n' => JWT::urlsafeB64Encode($details['rsa']['n']), 'e' => JWT::urlsafeB64Encode($details['rsa']['e'])];
            $this->jwk += ['kid' => 'provider-test', 'alg' => $algorithm, 'use' => 'sig'];
        }
        $this->config = AuthConfiguration::normalize([
            'provider' => $provider, 'issuer' => 'https://auth.example.com', 'algorithm' => $algorithm, 'key_source' => $source,
            'jwks_url' => 'https://auth.example.com/keys', 'public_key' => $publicKey,
            'shared_secret' => $source === 'shared_secret' ? $this->signingKey : '',
            'audience' => 'wordpress', 'authorized_parties' => ['https://store.example.com'],
            'required_claims' => [['claim' => 'tenant', 'operator' => 'equals', 'value' => 'store']],
            'webhook_protocol' => 'standard', 'webhook_secret' => 'whsec_' . base64_encode(str_repeat('w', 32)),
        ]);
        $this->clearKeys();
        (new AuthSettings())->setData($this->config)->save();
    }

    private function clearKeys(): void
    {
        if (!$this->config) return;
        $key = 'kizlo_jwks_' . hash('sha256', $this->config['jwks_url'] . ':' . $this->config['algorithm']);
        delete_transient($key);
        delete_option($key . '_refresh');
    }

    private function token(array $changes = []): string
    {
        return JWT::encode(array_replace([
            'iss' => $this->config['issuer'], 'sub' => 'user_123', 'exp' => time() + 120, 'aud' => $this->config['audience'],
            'email' => 'shopper@example.com', 'email_verified' => true, 'tenant' => 'store',
            'sid' => 'session_123', 'azp' => 'https://store.example.com', 'gty' => $this->config['provider'] === 'kinde' ? ['authorization_code'] : 'authorization_code',
            'role' => 'authenticated', 'session_id' => 'session_123',
        ], $changes), $this->signingKey, $this->config['algorithm'], 'provider-test');
    }

    private function request(string $access, string $token): WP_REST_Request
    {
        $request = new WP_REST_Request('GET', '/kizlo/v1/provider-test/' . $access);
        $request->set_header('Authorization', 'Bearer ' . $token);
        return $request;
    }

    private function dispatch(string $access, string $token): WP_REST_Response
    {
        return rest_get_server()->dispatch($this->request($access, $token));
    }
}
