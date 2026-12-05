<?php

namespace Kizlo\Tests\Auth;

use Firebase\JWT\JWT;
use Kizlo\Modules\Auth\AuthModule;
use Kizlo\Modules\Auth\Identity;
use Kizlo\Modules\Auth\RoutePermissions;
use Kizlo\Modules\Settings\Auth\AuthSettings;
use Kizlo\Tests\TestCase;
use WP_Error;
use WP_REST_Request;

final class AuthModuleTest extends TestCase
{
    private string $privateKey = '';

    protected function setUp(): void
    {
        parent::setUp();
        wp_set_current_user(0);
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($key, $this->privateKey);
        (new AuthSettings())->setData([
            'provider' => 'custom', 'webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => 'https://auth.example.com', 'key_source' => 'public_key',
            'public_key' => openssl_pkey_get_details($key)['key'], 'audience' => 'wordpress',
        ])->save();
    }

    public function test_an_absent_token_is_a_guest(): void
    {
        self::assertNull(AuthModule::identity(new WP_REST_Request('GET', '/kizlo/v1/test')));
    }

    public function test_an_unverified_session_is_authenticated_without_becoming_a_wordpress_user(): void
    {
        $identity = AuthModule::identity($this->request(['email' => 'someone@example.com', 'email_verified' => false]));
        self::assertInstanceOf(Identity::class, $identity);
        self::assertFalse($identity->emailVerified);
        self::assertSame(0, get_current_user_id());
    }

    public function test_an_invalid_supplied_token_does_not_become_a_guest_on_public_routes(): void
    {
        $request = new WP_REST_Request('GET', '/kizlo/v1/test');
        $request->set_header('Authorization', 'Bearer invalid.token.signature');
        $result = RoutePermissions::check($request, 'public');
        self::assertInstanceOf(WP_Error::class, $result);
        self::assertSame(401, $result->get_error_data()['status']);
    }

    public function test_expired_tokens_return_401_not_infrastructure_errors(): void
    {
        $result = AuthModule::identity($this->request(['exp' => time() - 120]));
        self::assertInstanceOf(WP_Error::class, $result);
        self::assertSame(401, $result->get_error_data()['status']);
    }

    public function test_a_valid_external_identity_never_grants_administrator_access(): void
    {
        $result = RoutePermissions::check($this->request(), 'admin');
        self::assertInstanceOf(WP_Error::class, $result);
        self::assertSame(401, $result->get_error_data()['status']);
    }

    public function test_shared_secret_identity_authenticates_without_granting_administrator_access(): void
    {
        $secret = str_repeat('s', 64);
        (new AuthSettings())->setData([
            'provider' => 'custom', 'webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => 'https://auth.example.com',
            'key_source' => 'shared_secret', 'algorithm' => 'HS256', 'shared_secret' => $secret,
        ])->save();
        $request = new WP_REST_Request('GET', '/kizlo/v1/test');
        $request->set_header('Authorization', 'Bearer ' . JWT::encode([
            'iss' => 'https://auth.example.com', 'sub' => 'user_123', 'exp' => time() + 60,
        ], $secret, 'HS256'));
        self::assertTrue(RoutePermissions::check($request, 'authenticated'));
        self::assertSame(0, get_current_user_id());
        self::assertInstanceOf(WP_Error::class, RoutePermissions::check($request, 'admin'));
    }

    public function test_the_admin_settings_route_preserves_the_exact_signing_secret(): void
    {
        $this->actingAsAdmin();
        $secret = ' ' . str_repeat('s', 62) . ' ';
        $request = new WP_REST_Request('PUT', '/kizlo/v1/settings/auth');
        $request->set_header('Content-Type', 'application/json');
        $request->set_body(wp_json_encode([
            'provider' => 'custom', 'webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => 'https://auth.example.com',
            'key_source' => 'shared_secret', 'algorithm' => 'HS256', 'shared_secret' => $secret,
        ]));
        $response = rest_get_server()->dispatch($request);
        self::assertSame(200, $response->get_status());
        self::assertSame($secret, AuthSettings::load()->getData()['shared_secret']);
    }

    public function test_a_valid_unverified_session_can_reach_authenticated_operations(): void
    {
        self::assertTrue(RoutePermissions::check($this->request(['email_verified' => false]), 'authenticated'));
    }

    public function test_webhook_settings_persist_through_the_admin_route_and_stay_out_of_public_site_data(): void
    {
        $this->actingAsAdmin();
        $secret = 'whsec_' . base64_encode(str_repeat('w', 32));
        $request = new WP_REST_Request('PUT', '/kizlo/v1/settings/auth');
        $request->set_header('Content-Type', 'application/json');
        $request->set_body(wp_json_encode(['webhook_secret' => $secret]));
        self::assertSame(200, rest_get_server()->dispatch($request)->get_status());
        self::assertArrayNotHasKey('webhook_enabled', AuthSettings::load()->getData());
        self::assertSame($secret, AuthSettings::load()->getData()['webhook_secret']);
        wp_set_current_user(0);
        unset($GLOBALS['wp_rest_application_password_uuid']);
        $public = rest_get_server()->dispatch(new WP_REST_Request('GET', '/kizlo/v1/site'));
        self::assertSame(200, $public->get_status());
        self::assertStringNotContainsString($secret, wp_json_encode($public->get_data()));
        self::assertArrayNotHasKey('auth', $public->get_data());
    }

    public function test_an_enabled_provider_cannot_be_saved_without_required_webhook_credentials(): void
    {
        $this->actingAsAdmin();
        $request = new WP_REST_Request('PUT', '/kizlo/v1/settings/auth');
        $request->set_header('Content-Type', 'application/json');
        $request->set_body(wp_json_encode(['provider' => 'custom', 'webhook_protocol' => 'standard', 'webhook_secret' => '']));
        self::assertSame(400, rest_get_server()->dispatch($request)->get_status());
        self::assertNotSame('', AuthSettings::load()->getData()['webhook_secret']);
    }

    public function test_stored_optional_webhook_flags_are_removed_without_disabling_the_receiver(): void
    {
        update_option('kizlo_settings_auth', array_replace(AuthSettings::load()->getData(), ['webhook_enabled' => false]));
        $settings = AuthSettings::load();
        self::assertArrayNotHasKey('webhook_enabled', $settings->getData());
        $settings->save();
        self::assertArrayNotHasKey('webhook_enabled', get_option('kizlo_settings_auth'));
        self::assertSame('custom', $settings->getData()['provider']);
    }

    /** @dataProvider providerPresets */
    public function test_admin_settings_persist_new_provider_presets(string $provider, string $algorithm, string $issuer): void
    {
        $this->actingAsAdmin();
        $request = new WP_REST_Request('PUT', '/kizlo/v1/settings/auth');
        $request->set_header('Content-Type', 'application/json');
        $request->set_body(wp_json_encode([
            'provider' => $provider, 'issuer' => 'https://auth.example.com', 'audience' => 'wordpress', 'algorithm' => $algorithm,
        ]));
        $response = rest_get_server()->dispatch($request);
        self::assertSame(200, $response->get_status());
        $saved = AuthSettings::load()->getData();
        self::assertSame($provider, $saved['provider']);
        self::assertSame($algorithm, $saved['algorithm']);
        self::assertSame($issuer, $saved['issuer']);
        self::assertSame('jwks', $saved['key_source']);
    }

    public static function providerPresets(): array
    {
        return [['auth0', 'RS256', 'https://auth.example.com/'], ['supabase', 'ES256', 'https://auth.example.com/auth/v1']];
    }

    public function test_native_administrator_authentication_is_preserved(): void
    {
        $this->actingAsAdmin();
        self::assertTrue(RoutePermissions::check(new WP_REST_Request('GET', '/kizlo/v1/test'), 'admin'));
    }

    public function test_custom_access_requires_an_explicit_permission_check(): void
    {
        $request = new WP_REST_Request('POST', '/kizlo/v1/cart');
        self::assertInstanceOf(WP_Error::class, RoutePermissions::check($request, 'custom'));
        self::assertTrue(RoutePermissions::check($request, 'custom', static fn($received) => $received === $request));
        $denial = new WP_Error('no_cart', 'Missing cart session.', ['status' => 401]);
        self::assertSame($denial, RoutePermissions::check($request, 'custom', static fn() => $denial));
    }

    private function request(array $claims = []): WP_REST_Request
    {
        $request = new WP_REST_Request('GET', '/kizlo/v1/test');
        $token = JWT::encode(array_replace([
            'iss' => 'https://auth.example.com', 'sub' => 'user_123', 'aud' => 'wordpress',
            'email' => 'shopper@example.com', 'email_verified' => true, 'exp' => time() + 60,
        ], $claims), $this->privateKey, 'RS256');
        $request->set_header('Authorization', 'Bearer ' . $token);
        return $request;
    }
}
