<?php

namespace Kizlo\Tests\Auth;

use InvalidArgumentException;
use Kizlo\Modules\Auth\AuthConfiguration;
use PHPUnit\Framework\TestCase;

final class WebhookVerificationTest extends TestCase
{
    /** @dataProvider invalidCustomConfiguration */
    public function test_invalid_custom_webhook_configuration_cannot_enable_auth(array $options): void
    {
        $this->expectException(InvalidArgumentException::class);
        AuthConfiguration::normalize(array_replace([
            'provider' => 'custom', 'issuer' => 'https://auth.example.com', 'jwks_url' => 'https://auth.example.com/session-keys',
            'webhook_protocol' => 'header', 'webhook_secret' => str_repeat('k', 64),
            'webhook_issuer' => 'https://hooks.example.com', 'webhook_audience' => 'webhook-api', 'webhook_jwks_url' => 'https://hooks.example.com/keys',
        ], $options));
    }

    public static function invalidCustomConfiguration(): array
    {
        return [
            'explicit protocol required' => [['webhook_protocol' => '']],
            'invalid Standard Webhooks ID header' => [['webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'webhook_message_id_header' => "svix-id\r\nHost"]],
            'unsafe Standard Webhooks time header' => [['webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'webhook_timestamp_header' => 'cookie']],
            'unsafe Standard Webhooks signature header' => [['webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'webhook_standard_signature_header' => 'host']],
            'duplicate Standard Webhooks headers' => [['webhook_protocol' => 'standard', 'webhook_secret' => base64_encode(str_repeat('w', 32)), 'webhook_message_id_header' => 'WEBHOOK-SIGNATURE']],
            'invalid JWT check flag' => [['webhook_verify_issuer' => 'false']],
            'invalid expiration flag' => [['webhook_require_expiration' => 0]],
            'invalid ID source' => [['webhook_event_id_source' => 'automatic']],
            'invalid webhook rules' => [['webhook_required_claims' => [['claim' => 'schema', 'operator' => 'eval']]]],
            'invalid event mappings object' => [['webhook_event_types' => ['UPDATE' => 'user.updated']]],
            'invalid mapped type' => [['webhook_event_types' => [['from' => 'UPDATE', 'to' => 'invalid type']]]],
            'duplicate event mapping' => [['webhook_event_types' => [['from' => 'UPDATE', 'to' => 'user.updated'], ['from' => 'UPDATE', 'to' => 'user.created']]]],
            'invalid mapped path' => [['webhook_event_types' => [['from' => 'UPDATE', 'to' => 'user.updated', 'subject_claim' => 'record..id']]]],
            'invalid event fields object' => [['webhook_event_data_fields' => ['record' => 'id']]],
            'invalid event field path' => [['webhook_event_data_fields' => ['record..password']]],
            'invalid signed timestamp path' => [['webhook_timestamp_claim' => 'event..timestamp']],
            'invalid fallback path' => [['webhook_event_time_fallback_claim' => 'event..timestamp']],
            'invalid webhook clock tolerance' => [['webhook_clock_tolerance' => 61]],
            'unsupported protocol' => [['webhook_protocol' => 'automatic']],
            'unsafe header' => [['webhook_token_header' => 'cookie']],
            'header injection' => [['webhook_token_header' => "x-webhook\r\nAuthorization"]],
            'prefix injection' => [['webhook_token_prefix' => "Bearer\r\n"]],
            'unsupported HMAC algorithm' => [['webhook_protocol' => 'hmac', 'webhook_hmac_algorithm' => 'md5']],
            'unsupported signature encoding' => [['webhook_protocol' => 'hmac', 'webhook_signature_encoding' => 'url']],
            'unsupported secret encoding' => [['webhook_protocol' => 'hmac', 'webhook_secret_encoding' => 'url']],
            'invalid base64 secret' => [['webhook_protocol' => 'hmac', 'webhook_secret_encoding' => 'base64', 'webhook_secret' => '!']],
            'short decoded secret' => [['webhook_protocol' => 'hmac', 'webhook_secret_encoding' => 'base64', 'webhook_secret' => base64_encode('short')]],
            'short SHA512 secret' => [['webhook_protocol' => 'hmac', 'webhook_hmac_algorithm' => 'sha512', 'webhook_secret' => str_repeat('k', 63)]],
            'missing signed timestamp' => [['webhook_protocol' => 'hmac', 'webhook_event_time_claim' => '']],
            'invalid timestamp format' => [['webhook_timestamp_format' => 'automatic']],
            'invalid age' => [['webhook_max_age' => 0]],
            'fractional age' => [['webhook_max_age' => 300.5]],
            'oversized age' => [['webhook_max_age' => 259201]],
            'empty event ID mapping' => [['webhook_event_id_claim' => '']],
            'invalid event field' => [['webhook_event_type_claim' => 'event..type']],
            'JWT algorithm confusion' => [['webhook_protocol' => 'jwt', 'webhook_algorithm' => 'HS256', 'webhook_key_source' => 'jwks']],
            'JWT without issuer' => [['webhook_protocol' => 'jwt', 'webhook_issuer' => '']],
            'JWT without audience' => [['webhook_protocol' => 'jwt', 'webhook_audience' => '']],
            'JWT with an insecure key URL' => [['webhook_protocol' => 'jwt', 'webhook_jwks_url' => 'http://hooks.example.com/keys']],
            'JWT unsupported algorithm' => [['webhook_protocol' => 'jwt', 'webhook_algorithm' => 'none']],
        ];
    }
}
