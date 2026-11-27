<?php

namespace Kizlo\Tests\Auth;

use Firebase\JWT\JWT;
use Kizlo\Modules\Auth\WebhookReceiver;
use Kizlo\Modules\Settings\Auth\AuthSettings;
use Kizlo\Tests\TestCase;
use RuntimeException;
use StandardWebhooks\Webhook;
use WP_REST_Request;

final class WebhookReceiverTest extends TestCase
{
    private array $events = [];
    private string $secret;

    protected function setUp(): void
    {
        parent::setUp();
        wp_set_current_user(0);
        $this->secret = 'whsec_' . base64_encode(str_repeat('s', 32));
        $this->configure('clerk');
        add_action('kizlo_auth_webhook', [$this, 'record']);
    }

    protected function tearDown(): void
    {
        remove_action('kizlo_auth_webhook', [$this, 'record']);
        parent::tearDown();
    }

    public function record(array $event): void
    {
        $this->events[] = $event;
    }

    public function test_clerk_events_dispatch_once_without_creating_customers(): void
    {
        $before = count_users()['total_users'];
        $response = $this->send('clerk', $this->clerkBody(), $this->signedHeaders($this->clerkBody()));
        self::assertSame(200, $response->get_status());
        self::assertSame(false, $response->get_data()['duplicate']);
        self::assertSame('clerk', $this->events[0]['provider']);
        self::assertSame('user_123', $this->events[0]['subject']);
        self::assertSame('user.updated', $this->events[0]['type']);
        $duplicate = $this->send('clerk', $this->clerkBody(), $this->signedHeaders($this->clerkBody()));
        self::assertSame(true, $duplicate->get_data()['duplicate']);
        self::assertCount(1, $this->events);
        self::assertSame($before, count_users()['total_users']);
        self::assertSame(0, get_current_user_id());
    }

    /** @dataProvider invalidSignatures */
    public function test_clerk_rejects_invalid_signatures_and_delivery_timestamps(string $case): void
    {
        $body = $this->clerkBody();
        $headers = $this->signedHeaders($body);
        if ($case === 'missing') $headers = [];
        if ($case === 'tampered') $body = str_replace('user_123', 'user_456', $body);
        if ($case === 'old') $headers = $this->signedHeaders($body, time() - 301);
        if ($case === 'future') $headers = $this->signedHeaders($body, time() + 301);
        if ($case === 'malformed') $headers['svix-signature'] = 'v1';
        self::assertSame(401, $this->send('clerk', $body, $headers)->get_status());
        self::assertSame([], $this->events);
    }

    public static function invalidSignatures(): array
    {
        return [['missing'], ['tampered'], ['old'], ['future'], ['malformed']];
    }

    public function test_disabled_and_mismatched_provider_routes_are_rejected(): void
    {
        self::assertSame(404, $this->send('auth0', '{}')->get_status());
        (new AuthSettings())->setData(['provider' => 'disabled'])->save();
        self::assertSame(404, $this->send('clerk', $this->clerkBody(), $this->signedHeaders($this->clerkBody()))->get_status());
    }

    public function test_custom_providers_use_standard_webhook_headers(): void
    {
        $this->configure('custom');
        $headers = [];
        foreach ($this->signedHeaders($this->clerkBody()) as $key => $value) $headers[str_replace('svix-', 'webhook-', $key)] = $value;
        self::assertSame(200, $this->send('custom', $this->clerkBody(), $headers)->get_status());
        self::assertSame('custom', $this->events[0]['provider']);
    }

    /** @dataProvider manualClerkSignatures */
    public function test_manual_clerk_webhooks_match_the_preset(string $case, int $status): void
    {
        $body = $this->clerkBody();
        $headers = $this->signedHeaders($body);
        if ($case === 'tampered') $body = str_replace('user_123', 'user_456', $body);
        if ($case === 'stale') $headers = $this->signedHeaders($body, time() - 301);
        if ($case === 'future') $headers = $this->signedHeaders($body, time() + 301);
        if ($case === 'missing ID') unset($headers['svix-id']);
        if ($case === 'missing time') unset($headers['svix-timestamp']);
        if ($case === 'missing signature') unset($headers['svix-signature']);
        if ($case === 'wrong headers') $headers = ['webhook-id' => $headers['svix-id'], 'webhook-timestamp' => $headers['svix-timestamp'], 'webhook-signature' => $headers['svix-signature']];
        self::assertSame($status, $this->send('clerk', $body, $headers)->get_status());
        $this->configure('custom', ['webhook_message_id_header' => 'svix-id', 'webhook_timestamp_header' => 'svix-timestamp',
            'webhook_standard_signature_header' => 'svix-signature']);
        self::assertSame($status, $this->send('custom', $body, $headers)->get_status());
        if ($status === 200) {
            self::assertEquals(array_replace($this->events[0], ['provider' => 'custom']), $this->events[1]);
            self::assertSame(true, $this->send('custom', $body, $headers)->get_data()['duplicate']);
            self::assertCount(2, $this->events);
        } else {
            self::assertSame([], $this->events);
        }
    }

    public static function manualClerkSignatures(): array
    {
        return [['valid', 200], ['tampered', 401], ['stale', 401], ['future', 401], ['missing ID', 401], ['missing time', 401], ['missing signature', 401], ['wrong headers', 401]];
    }

    public function test_auth0_bearer_events_do_not_use_or_bypass_session_authentication(): void
    {
        $this->configure('auth0');
        $body = wp_json_encode(['specversion' => '1.0', 'type' => 'user.updated', 'id' => 'evt_123',
            'time' => '2026-12-01T12:00:00Z', 'data' => ['object' => ['user_id' => 'auth0|123', 'email' => 'shopper@example.com']]]);
        self::assertSame(401, $this->send('auth0', $body)->get_status());
        self::assertSame(200, $this->send('auth0', $body, ['Authorization' => 'Bearer ' . $this->secret])->get_status());
        self::assertSame('auth0|123', $this->events[0]['subject']);
        $request = new WP_REST_Request('GET', '/kizlo/v1/site');
        $request->set_header('Authorization', 'Bearer ' . $this->secret);
        self::assertSame(401, rest_get_server()->dispatch($request)->get_status());
        $wrongMethod = new WP_REST_Request('GET', '/kizlo/v1/auth/webhooks/auth0');
        $wrongMethod->set_header('Authorization', 'Bearer ' . $this->secret);
        self::assertSame(401, rest_get_server()->dispatch($wrongMethod)->get_status());
        self::assertSame(401, $this->send('auth0', $body, ['Authorization' => 'Bearer incorrect'])->get_status());
    }

    /** @dataProvider databaseEvents */
    public function test_supabase_normalizes_auth_user_events_without_exposing_credentials(string $operation, string $type): void
    {
        $this->configure('supabase');
        $record = ['id' => 'user_123', 'email' => 'shopper@example.com', 'updated_at' => '2026-12-01T12:00:00Z',
            'encrypted_password' => 'private-password-hash', 'confirmation_token' => 'private-token'];
        $body = wp_json_encode(['type' => $operation, 'schema' => 'auth', 'table' => 'users',
            'record' => $operation === 'DELETE' ? null : $record, 'old_record' => $record]);
        self::assertSame(200, $this->send('supabase', $body, ['Authorization' => 'Bearer ' . $this->secret])->get_status());
        self::assertSame($type, $this->events[0]['type']);
        self::assertSame('user_123', $this->events[0]['subject']);
        self::assertStringNotContainsString('private-password-hash', wp_json_encode($this->events));
        self::assertStringNotContainsString('private-token', wp_json_encode($this->events));
    }

    public static function databaseEvents(): array
    {
        return [['INSERT', 'user.created'], ['UPDATE', 'user.updated'], ['DELETE', 'user.deleted']];
    }

    public function test_supabase_rejects_other_tables(): void
    {
        $this->configure('supabase');
        $body = wp_json_encode(['type' => 'UPDATE', 'schema' => 'public', 'table' => 'orders', 'record' => ['id' => '123']]);
        self::assertSame(401, $this->send('supabase', $body, ['Authorization' => 'Bearer ' . $this->secret])->get_status());
    }

    /** @dataProvider kindeEvents */
    public function test_kinde_verifies_event_jwts_independently_of_user_session_claims(string $case, int $status): void
    {
        $this->configure('kinde');
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($key, $private);
        $rsa = openssl_pkey_get_details($key)['rsa'];
        $jwk = ['kid' => 'webhook', 'alg' => 'RS256', 'kty' => 'RSA',
            'n' => JWT::urlsafeB64Encode($rsa['n']), 'e' => JWT::urlsafeB64Encode($rsa['e'])];
        $fetch = static function ($response, $args, $url) use ($jwk) {
            self::assertSame('https://auth.example.com/.well-known/jwks', $url);
            return ['response' => ['code' => 200], 'body' => wp_json_encode(['keys' => [$jwk]])];
        };
        add_filter('pre_http_request', $fetch, 10, 3);
        try {
            $payload = ['event_id' => 'event_123', 'type' => 'user.updated', 'data' => ['user' => ['id' => 'kp_123']],
                'timestamp' => gmdate('c'), 'event_timestamp' => gmdate('c', time() - DAY_IN_SECONDS)];
            if ($case === 'old') $payload['timestamp'] = gmdate('c', time() - 4 * DAY_IN_SECONDS);
            if ($case === 'future') $payload['timestamp'] = gmdate('c', time() + 600);
            if ($case === 'session') $payload = ['iss' => 'https://auth.example.com', 'sub' => 'kp_123', 'aud' => 'wordpress', 'exp' => time() + 60];
            $token = $case === 'algorithm' ? JWT::encode($payload, str_repeat('a', 64), 'HS256', 'webhook') : JWT::encode($payload, $private, 'RS256', 'webhook');
            self::assertSame($status, $this->send('kinde', $token, ['Content-Type' => 'application/jwt'])->get_status());
            if ($status === 200) self::assertSame('kp_123', $this->events[0]['subject']);
            else self::assertSame([], $this->events);
        } finally {
            remove_filter('pre_http_request', $fetch);
        }
    }

    public static function kindeEvents(): array
    {
        return [['valid', 200], ['old', 401], ['future', 401], ['session', 401], ['algorithm', 401]];
    }

    public function test_failed_handlers_are_retried_before_recording_success(): void
    {
        $attempts = 0;
        $handler = static function () use (&$attempts): void {
            if (++$attempts === 1) throw new RuntimeException('Temporary integration failure.');
        };
        add_action('kizlo_auth_webhook', $handler);
        try {
            self::assertSame(503, $this->send('clerk', $this->clerkBody(), $this->signedHeaders($this->clerkBody()))->get_status());
            self::assertSame(200, $this->send('clerk', $this->clerkBody(), $this->signedHeaders($this->clerkBody()))->get_status());
            self::assertSame(true, $this->send('clerk', $this->clerkBody(), $this->signedHeaders($this->clerkBody()))->get_data()['duplicate']);
            self::assertSame(2, $attempts);
        } finally {
            remove_action('kizlo_auth_webhook', $handler);
        }
    }

    public function test_reusing_an_event_id_with_different_data_is_a_conflict(): void
    {
        self::assertSame(200, $this->send('clerk', $this->clerkBody(), $this->signedHeaders($this->clerkBody()))->get_status());
        $other = str_replace('user_123', 'user_456', $this->clerkBody());
        self::assertSame(409, $this->send('clerk', $other, $this->signedHeaders($other))->get_status());
        self::assertCount(1, $this->events);
    }

    public function test_oversized_payloads_are_rejected(): void
    {
        self::assertSame(413, $this->send('clerk', str_repeat('x', 262145))->get_status());
    }

    public function test_expired_receipts_are_cleaned_without_deleting_other_options(): void
    {
        update_option('kizlo_auth_event_expired', (time() - 1) . ':hash', false);
        update_option('kizlo_auth_event_current', (time() + 60) . ':hash', false);
        update_option('other_option', 'value');
        (new WebhookReceiver())->cleanup();
        self::assertFalse(get_option('kizlo_auth_event_expired'));
        self::assertNotFalse(get_option('kizlo_auth_event_current'));
        self::assertSame('value', get_option('other_option'));
    }

    /** @dataProvider customHmacFormats */
    public function test_custom_hmac_uses_configured_headers_encodings_and_event_fields(string $algorithm, string $encoding, string $secretEncoding): void
    {
        $secret = str_repeat('h', 64);
        $this->configure('custom', [
            'webhook_protocol' => 'hmac', 'webhook_secret' => $secretEncoding === 'base64' ? base64_encode($secret) : $secret,
            'webhook_hmac_algorithm' => $algorithm, 'webhook_secret_encoding' => $secretEncoding,
            'webhook_signature_header' => 'X-Provider-Signature', 'webhook_signature_prefix' => $algorithm . '=', 'webhook_signature_encoding' => $encoding,
            'webhook_event_id_claim' => 'event.key', 'webhook_event_type_claim' => 'event.name', 'webhook_event_data_claim' => 'content',
            'webhook_event_subject_claim' => 'event.user.id', 'webhook_event_time_claim' => 'event.when',
        ]);
        $body = wp_json_encode(['event' => ['key' => 'evt_hmac', 'name' => 'Customer.Updated', 'user' => ['id' => 'custom_123'], 'when' => time()], 'content' => ['active' => true]]);
        $bytes = hash_hmac($algorithm, $body, $secret, true);
        $signature = $algorithm . '=' . ($encoding === 'hex' ? bin2hex($bytes) : base64_encode($bytes));
        self::assertSame(200, $this->send('custom', $body, ['X-Provider-Signature' => $signature])->get_status());
        self::assertSame('evt_hmac', $this->events[0]['id']);
        self::assertSame('Customer.Updated', $this->events[0]['type']);
        self::assertSame('custom_123', $this->events[0]['subject']);
        self::assertSame(['active' => true], $this->events[0]['data']);
    }

    public static function customHmacFormats(): array
    {
        return [['sha256', 'hex', 'raw'], ['sha384', 'base64', 'raw'], ['sha512', 'base64', 'base64']];
    }

    /** @dataProvider invalidCustomHmac */
    public function test_custom_hmac_rejects_tampering_stale_timestamps_and_signature_format_changes(string $case): void
    {
        $secret = str_repeat('h', 64);
        $this->configure('custom', ['webhook_protocol' => 'hmac', 'webhook_secret' => $secret]);
        $payload = ['id' => 'hmac_123', 'type' => 'user.updated', 'data' => ['id' => 'user_123'], 'timestamp' => time()];
        if ($case === 'old') $payload['timestamp'] -= 600;
        if ($case === 'future') $payload['timestamp'] += 600;
        $body = wp_json_encode($payload);
        $signature = hash_hmac('sha256', $body, $secret);
        if ($case === 'tampered') $body = str_replace('user_123', 'user_456', $body);
        if ($case === 'format') $signature = base64_encode(hex2bin($signature));
        if ($case === 'prefix') $signature = 'sha256=' . $signature;
        self::assertSame(401, $this->send('custom', $body, ['x-webhook-signature' => $signature])->get_status());
        self::assertSame([], $this->events);
    }

    public static function invalidCustomHmac(): array
    {
        return [['old'], ['future'], ['tampered'], ['format'], ['prefix']];
    }

    public function test_custom_hmac_supports_a_signed_iso_timestamp_and_the_complete_event_as_data(): void
    {
        $secret = str_repeat('h', 64);
        $this->configure('custom', ['webhook_protocol' => 'hmac', 'webhook_secret' => $secret,
            'webhook_timestamp_format' => 'iso8601', 'webhook_event_data_claim' => '', 'webhook_event_subject_claim' => '']);
        $payload = ['id' => 'iso_123', 'type' => 'user.updated', 'timestamp' => gmdate('c')];
        $body = wp_json_encode($payload);
        self::assertSame(200, $this->send('custom', $body, ['x-webhook-signature' => hash_hmac('sha256', $body, $secret)])->get_status());
        self::assertSame($payload, $this->events[0]['data']);
        self::assertNull($this->events[0]['subject']);
    }

    public function test_custom_header_authentication_preserves_the_exact_prefix(): void
    {
        $secret = str_repeat('t', 64);
        $this->configure('custom', ['webhook_protocol' => 'header', 'webhook_secret' => $secret,
            'webhook_token_header' => 'x-provider-token', 'webhook_token_prefix' => 'Token ']);
        $body = wp_json_encode(['id' => 'evt_header', 'type' => 'user.updated', 'data' => ['id' => 'user_123']]);
        self::assertSame(401, $this->send('custom', $body, ['Authorization' => 'Token ' . $secret])->get_status());
        self::assertSame(200, $this->send('custom', $body, ['x-provider-token' => 'Token ' . $secret])->get_status());
        self::assertSame('Token ', AuthSettings::load()->getData()['webhook_token_prefix']);
    }

    /** @dataProvider customJwtKeys */
    public function test_custom_webhook_jwt_uses_separate_keys_and_claim_validation(string $algorithm, string $source): void
    {
        $secret = ' ' . str_repeat('k', 62) . ' ';
        $options = ['webhook_protocol' => 'jwt', 'webhook_key_source' => $source, 'webhook_algorithm' => $algorithm,
            'webhook_secret' => $source === 'shared_secret' ? $secret : '',
            'webhook_issuer' => 'https://hooks.example.com', 'webhook_audience' => 'webhook-api', 'webhook_event_time_claim' => 'iat',
            'webhook_jwks_url' => 'https://hooks.example.com/keys'];
        $jwk = [];
        if ($source !== 'shared_secret') {
            $key = openssl_pkey_new($algorithm === 'ES256'
                ? ['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']
                : ['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
            openssl_pkey_export($key, $secret);
            $details = openssl_pkey_get_details($key);
            $options['webhook_public_key'] = $details['key'];
            if ($source === 'jwks') $jwk = ['kid' => 'webhook-key', 'kty' => 'RSA', 'alg' => 'RS256',
                'n' => JWT::urlsafeB64Encode($details['rsa']['n']), 'e' => JWT::urlsafeB64Encode($details['rsa']['e'])];
        }
        $this->configure('custom', $options);
        $fetch = static function ($response, $args, $url) use ($jwk) {
            self::assertSame('https://hooks.example.com/keys', $url);
            return ['response' => ['code' => 200], 'body' => wp_json_encode(['keys' => [$jwk]])];
        };
        add_filter('pre_http_request', $fetch, 10, 3);
        try {
            $payload = ['id' => 'jwt_123', 'type' => 'user.updated', 'data' => ['id' => 'user_123'],
                'iss' => 'https://hooks.example.com', 'aud' => ['webhook-api', 'other'], 'exp' => time() + 60, 'iat' => time()];
            $token = JWT::encode($payload, $secret, $algorithm, 'webhook-key');
            self::assertSame(200, $this->send('custom', $token)->get_status());
            self::assertSame('user_123', $this->events[0]['subject']);
        } finally {
            remove_filter('pre_http_request', $fetch);
        }
    }

    public static function customJwtKeys(): array
    {
        return [['RS256', 'public_key'], ['ES256', 'public_key'], ['RS256', 'jwks'],
            ['HS256', 'shared_secret'], ['HS384', 'shared_secret'], ['HS512', 'shared_secret']];
    }

    /** @dataProvider invalidCustomJwt */
    public function test_custom_webhook_jwt_rejects_session_tokens_wrong_algorithms_and_missing_expiry(string $case): void
    {
        $secret = str_repeat('k', 64);
        $this->configure('custom', ['webhook_protocol' => 'jwt', 'webhook_key_source' => 'shared_secret', 'webhook_algorithm' => 'HS256',
            'webhook_secret' => $secret, 'webhook_issuer' => 'https://hooks.example.com', 'webhook_audience' => 'webhook-api', 'webhook_event_time_claim' => 'iat']);
        $payload = ['id' => 'jwt_123', 'type' => 'user.updated', 'data' => ['id' => 'user_123'],
            'iss' => 'https://hooks.example.com', 'aud' => 'webhook-api', 'exp' => time() + 60, 'iat' => time()];
        if ($case === 'issuer') $payload['iss'] = 'https://auth.example.com';
        if ($case === 'audience') $payload['aud'] = 'wordpress';
        if ($case === 'expiry') unset($payload['exp']);
        if ($case === 'expired') $payload['exp'] = time() - 60;
        if ($case === 'stale') $payload['iat'] -= 600;
        $token = JWT::encode($payload, $secret, $case === 'algorithm' ? 'HS512' : 'HS256');
        self::assertSame(401, $this->send('custom', $token)->get_status());
        self::assertSame([], $this->events);
    }

    public static function invalidCustomJwt(): array
    {
        return [['issuer'], ['audience'], ['expiry'], ['expired'], ['stale'], ['algorithm']];
    }

    /** @dataProvider predefinedWebhookCases */
    public function test_all_webhook_presets_are_reproducible_as_manual_settings(string $provider, string $case, int $status): void
    {
        $this->configure($provider);
        $headers = [];
        $fetch = null;
        if ($provider === 'clerk') {
            $body = $this->clerkBody();
            $headers = $this->signedHeaders($body);
            if ($case === 'tampered') $body .= ' ';
        } elseif ($provider === 'kinde') {
            $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
            openssl_pkey_export($key, $private);
            $rsa = openssl_pkey_get_details($key)['rsa'];
            $jwk = ['kid' => 'parity', 'alg' => 'RS256', 'kty' => 'RSA', 'n' => JWT::urlsafeB64Encode($rsa['n']), 'e' => JWT::urlsafeB64Encode($rsa['e'])];
            $fetch = static fn () => ['response' => ['code' => 200], 'body' => wp_json_encode(['keys' => [$jwk]])];
            add_filter('pre_http_request', $fetch);
            $payload = ['event_id' => 'kinde_parity', 'type' => 'user.updated', 'data' => ['user' => ['id' => 'kp_123']],
                'timestamp' => gmdate('c', time() - ($case === 'retry' ? 2 * DAY_IN_SECONDS : 0)), 'event_timestamp' => gmdate('c', time() - 100)];
            if ($case === 'fallback time') unset($payload['event_timestamp']);
            if ($case === 'stale') $payload['timestamp'] = gmdate('c', time() - 4 * DAY_IN_SECONDS);
            if ($case === 'missing timestamp') unset($payload['timestamp']);
            if ($case === 'expired') $payload['exp'] = time() - 60;
            if ($case === 'invalid expiration') $payload['exp'] = null;
            $body = JWT::encode($payload, $private, 'RS256', 'parity');
        } elseif ($provider === 'auth0') {
            $headers = ['Authorization' => 'Bearer ' . $this->secret];
            $payload = ['id' => 'auth0_parity', 'type' => 'user.updated', 'specversion' => '1.0', 'time' => gmdate('c'), 'data' => ['object' => ['user_id' => 'auth0|123']]];
            if ($case === 'wrong envelope') $payload['specversion'] = '2.0';
            if ($case === 'bad secret') $headers = ['Authorization' => 'Bearer incorrect'];
            $body = wp_json_encode($payload);
        } else {
            $headers = ['Authorization' => 'Bearer ' . $this->secret];
            $record = ['id' => 'user_123', 'email' => 'shopper@example.com', 'updated_at' => gmdate('c'),
                'encrypted_password' => 'never-dispatch-this', 'confirmation_token' => 'never-dispatch-this'];
            $payload = ['schema' => 'auth', 'table' => 'users', 'type' => in_array($case, ['INSERT', 'DELETE'], true) ? $case : 'UPDATE',
                'record' => $case === 'DELETE' ? null : $record, 'old_record' => $record];
            if ($case === 'wrong table') $payload['table'] = 'orders';
            if ($case === 'unsupported event') $payload['type'] = 'TRUNCATE';
            if ($case === 'delete chooses old record') {
                $payload['type'] = 'DELETE';
                $payload['record'] = ['id' => 'different_user', 'updated_at' => 'different-time'];
            }
            $body = wp_json_encode($payload);
        }
        try {
            self::assertSame($status, $this->send($provider, $body, $headers)->get_status());
            $preset = AuthSettings::load()->getData();
            // The manual profile keeps every setting and changes only its display/route identity.
            (new AuthSettings())->setData(array_replace($preset, ['provider' => 'custom']))->save();
            self::assertSame($status, $this->send('custom', $body, $headers)->get_status());
            if ($status === 200) {
                self::assertEquals(array_replace($this->events[0], ['provider' => 'custom']), $this->events[1]);
                self::assertSame(true, $this->send('custom', $body, $headers)->get_data()['duplicate']);
                self::assertCount(2, $this->events);
                if ($provider === 'supabase') {
                    self::assertSame('user_123', $this->events[1]['subject']);
                    self::assertStringNotContainsString('never-dispatch-this', wp_json_encode($this->events));
                }
            } else self::assertSame([], $this->events);
        } finally {
            if ($fetch !== null) remove_filter('pre_http_request', $fetch);
        }
    }

    public static function predefinedWebhookCases(): array
    {
        return [
            ['clerk', 'valid', 200], ['clerk', 'tampered', 401],
            ['kinde', 'valid', 200], ['kinde', 'retry', 200], ['kinde', 'fallback time', 200], ['kinde', 'stale', 401],
            ['kinde', 'missing timestamp', 401], ['kinde', 'expired', 401], ['kinde', 'invalid expiration', 401],
            ['auth0', 'valid', 200], ['auth0', 'wrong envelope', 401], ['auth0', 'bad secret', 401],
            ['supabase', 'INSERT', 200], ['supabase', 'UPDATE', 200], ['supabase', 'DELETE', 200],
            ['supabase', 'wrong table', 401], ['supabase', 'unsupported event', 401], ['supabase', 'delete chooses old record', 200],
        ];
    }

    private function configure(string $provider, array $options = []): void
    {
        if (in_array($provider, ['auth0', 'supabase'], true)) $this->secret = str_repeat('s', 64);
        (new AuthSettings())->setData(array_replace([
            'provider' => $provider, 'issuer' => 'https://auth.example.com', 'jwks_url' => 'https://auth.example.com/.well-known/jwks.json',
            'audience' => 'wordpress', 'authorized_parties' => ['https://store.example.com'],
            'webhook_secret' => $this->secret, 'webhook_protocol' => 'standard',
        ], $options))->save();
    }

    private function clerkBody(): string
    {
        return wp_json_encode(['type' => 'user.updated', 'data' => ['id' => 'user_123', 'email_addresses' => []]]);
    }

    private function signedHeaders(string $body, ?int $timestamp = null): array
    {
        $timestamp ??= time();
        return ['svix-id' => 'msg_123', 'svix-timestamp' => (string) $timestamp,
            'svix-signature' => (new Webhook($this->secret))->sign('msg_123', $timestamp, $body)];
    }

    private function send(string $provider, string $body, array $headers = []): \WP_REST_Response
    {
        $request = new WP_REST_Request('POST', '/kizlo/v1/auth/webhooks/' . $provider);
        $request->set_body($body);
        foreach ($headers as $name => $value) $request->set_header($name, $value);
        return rest_get_server()->dispatch($request);
    }
}
