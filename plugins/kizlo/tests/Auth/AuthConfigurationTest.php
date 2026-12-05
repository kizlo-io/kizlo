<?php

namespace Kizlo\Tests\Auth;

use InvalidArgumentException;
use Kizlo\Modules\Auth\AuthConfiguration;
use PHPUnit\Framework\TestCase;

final class AuthConfigurationTest extends TestCase
{
    public function test_authentication_is_disabled_until_configured(): void
    {
        self::assertSame('disabled', AuthConfiguration::normalize([])['provider']);
    }

    public function test_presets_derive_keys_from_the_configured_issuer(): void
    {
        $clerk = AuthConfiguration::normalize(['provider' => 'clerk', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => 'https://tenant.clerk.accounts.dev', 'authorized_parties' => ['http://localhost:3000']]);
        self::assertSame('https://tenant.clerk.accounts.dev/.well-known/jwks.json', $clerk['jwks_url']);
        $kinde = AuthConfiguration::normalize(['provider' => 'kinde', 'issuer' => 'https://tenant.kinde.com', 'audience' => 'wordpress']);
        self::assertSame('https://tenant.kinde.com/.well-known/jwks', $kinde['jwks_url']);
    }

    public function test_a_shared_secret_is_preserved_exactly(): void
    {
        $secret = ' ' . str_repeat('a', 62) . ' ';
        $config = AuthConfiguration::normalize([
            'provider' => 'custom', 'webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => 'https://auth.example.com',
            'key_source' => 'shared_secret', 'algorithm' => 'HS256', 'shared_secret' => $secret,
        ]);
        self::assertSame($secret, $config['shared_secret']);
    }

    public function test_auth0_derives_keys_and_preserves_the_trailing_issuer_slash(): void
    {
        $config = AuthConfiguration::normalize([
            'provider' => 'auth0', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => 'https://tenant.auth0.com', 'audience' => 'https://store.example.com',
            'email_claim' => 'https://store.example.com/email', 'email_verified_claim' => 'https://store.example.com/email_verified',
            'authorized_parties' => ['https://old.example.com'], 'shared_secret' => str_repeat('s', 64),
        ]);
        self::assertSame('https://tenant.auth0.com/', $config['issuer']);
        self::assertSame('https://tenant.auth0.com/.well-known/jwks.json', $config['jwks_url']);
        self::assertSame('RS256', $config['algorithm']);
        self::assertSame([], $config['authorized_parties']);
        self::assertSame('', $config['shared_secret']);
    }

    /** @dataProvider supabaseProjects */
    public function test_supabase_derives_its_issuer_keys_and_user_audience(string $url, string $algorithm): void
    {
        $config = AuthConfiguration::normalize([
            'provider' => 'supabase', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => $url, 'algorithm' => $algorithm,
            'audience' => 'service_role', 'key_source' => 'shared_secret', 'shared_secret' => str_repeat('s', 64),
        ]);
        self::assertSame('https://project.supabase.co/auth/v1', $config['issuer']);
        self::assertSame('https://project.supabase.co/auth/v1/.well-known/jwks.json', $config['jwks_url']);
        self::assertSame('authenticated', $config['audience']);
        self::assertSame($algorithm, $config['algorithm']);
        self::assertSame('jwks', $config['key_source']);
        self::assertSame('', $config['shared_secret']);
    }

    public static function supabaseProjects(): array
    {
        return [['https://project.supabase.co/', 'ES256'], ['https://project.supabase.co/auth/v1/', 'RS256']];
    }

    public function test_provider_presets_clear_an_unused_shared_secret(): void
    {
        $config = AuthConfiguration::normalize([
            'provider' => 'clerk', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'issuer' => 'https://tenant.clerk.accounts.dev',
            'authorized_parties' => ['https://store.example.com'],
            'key_source' => 'shared_secret', 'algorithm' => 'HS256', 'shared_secret' => str_repeat('a', 64),
        ]);
        self::assertSame('RS256', $config['algorithm']);
        self::assertSame('jwks', $config['key_source']);
        self::assertSame('', $config['shared_secret']);
    }

    /** @dataProvider invalidSettings */
    public function test_invalid_settings_are_rejected(array $settings): void
    {
        $this->expectException(InvalidArgumentException::class);
        AuthConfiguration::normalize(array_replace(['webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32))], $settings));
    }

    public static function invalidSettings(): array
    {
        return [
            'unknown provider' => [['provider' => 'other']],
            'removed optional webhook flag' => [['webhook_enabled' => false]],
            'missing Clerk webhook secret' => [['provider' => 'clerk', 'issuer' => 'https://auth.example.com', 'authorized_parties' => ['https://store.example.com'], 'webhook_secret' => '']],
            'short Auth0 webhook secret' => [['provider' => 'auth0', 'issuer' => 'https://auth.example.com', 'audience' => 'wordpress', 'webhook_secret' => 'short']],
            'invalid Supabase webhook secret' => [['provider' => 'supabase', 'issuer' => 'https://auth.example.com', 'webhook_secret' => str_repeat(' ', 64)]],
            'verification bypass' => [['verify_signature' => false]],
            'unsupported algorithm' => [['algorithm' => 'none']],
            'symmetric key confusion' => [['algorithm' => 'HS256']],
            'public key algorithm with a secret' => [['key_source' => 'shared_secret', 'algorithm' => 'RS256']],
            'HMAC with PEM keys' => [['key_source' => 'public_key', 'algorithm' => 'HS256']],
            'weak HS256 secret' => [['provider' => 'custom', 'webhook_protocol' => 'standard', 'issuer' => 'https://auth.example.com', 'key_source' => 'shared_secret', 'algorithm' => 'HS256', 'shared_secret' => str_repeat('a', 31)]],
            'weak HS384 secret' => [['provider' => 'custom', 'webhook_protocol' => 'standard', 'issuer' => 'https://auth.example.com', 'key_source' => 'shared_secret', 'algorithm' => 'HS384', 'shared_secret' => str_repeat('a', 47)]],
            'weak HS512 secret' => [['provider' => 'custom', 'webhook_protocol' => 'standard', 'issuer' => 'https://auth.example.com', 'key_source' => 'shared_secret', 'algorithm' => 'HS512', 'shared_secret' => str_repeat('a', 63)]],
            'blank HMAC secret' => [['provider' => 'custom', 'webhook_protocol' => 'standard', 'issuer' => 'https://auth.example.com', 'key_source' => 'shared_secret', 'algorithm' => 'HS256', 'shared_secret' => str_repeat(' ', 64)]],
            'PEM material as a secret' => [['provider' => 'custom', 'webhook_protocol' => 'standard', 'issuer' => 'https://auth.example.com', 'key_source' => 'shared_secret', 'algorithm' => 'HS256', 'shared_secret' => "-----BEGIN PUBLIC KEY-----\n" . str_repeat('a', 64)]],
            'large clock tolerance' => [['clock_tolerance' => 999999]],
            'fractional clock tolerance' => [['clock_tolerance' => 1.5]],
            'invalid subject path' => [['subject_claim' => 'sub..id']],
            'wildcard origin' => [['allowed_origins' => ['*']]],
            'origin path' => [['allowed_origins' => ['https://store.example.com/path']]],
            'origin credentials' => [['allowed_origins' => ['https://user:pass@store.example.com']]],
            'insecure remote origin' => [['allowed_origins' => ['http://store.example.com']]],
            'plain HTTP issuer' => [['provider' => 'clerk', 'issuer' => 'http://auth.example.com']],
            'issuer with credentials' => [['provider' => 'clerk', 'issuer' => 'https://user:pass@auth.example.com']],
            'missing clerk authorized parties' => [['provider' => 'clerk', 'issuer' => 'https://auth.example.com']],
            'missing kinde audience' => [['provider' => 'kinde', 'issuer' => 'https://tenant.kinde.com']],
            'missing auth0 audience' => [['provider' => 'auth0', 'issuer' => 'https://tenant.auth0.com']],
            'supabase HMAC' => [['provider' => 'supabase', 'issuer' => 'https://project.supabase.co', 'algorithm' => 'HS256']],
            'editable supabase email' => [['provider' => 'supabase', 'issuer' => 'https://project.supabase.co', 'email_claim' => 'user_metadata.email']],
            'editable supabase verification' => [['provider' => 'supabase', 'issuer' => 'https://project.supabase.co', 'email_verified_claim' => 'user_metadata.email_verified']],
            'invalid URL claim' => [['email_claim' => 'https://user:pass@store.example.com/email']],
            'invalid audience requirement' => [['audience_required' => 'false']],
            'invalid protected prefixes' => [['untrusted_claim_prefixes' => ['profile..private']]],
            'manual untrusted verified email' => [['untrusted_claim_prefixes' => ['profile'], 'email_verified_claim' => 'profile.verified']],
            'invalid rule operator' => [['required_claims' => [['claim' => 'role', 'operator' => 'execute']]]],
            'missing rule value' => [['required_claims' => [['claim' => 'role', 'operator' => 'equals']]]],
            'missing negative rule value' => [['required_claims' => [['claim' => 'sts', 'operator' => 'not_equals']]]],
            'object negative rule value' => [['required_claims' => [['claim' => 'sts', 'operator' => 'not_equals', 'value' => ['pending']]]]],
            'empty negative list rule value' => [['required_claims' => [['claim' => 'gty', 'operator' => 'not_contains', 'value' => '']]]],
            'non-string negative suffix rule' => [['required_claims' => [['claim' => 'sub', 'operator' => 'not_ends_with', 'value' => false]]]],
            'invalid rule list' => [['required_claims' => [['claim' => 'role', 'operator' => 'one_of', 'value' => 'admin']]]],
        ];
    }
}
