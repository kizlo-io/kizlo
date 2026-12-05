<?php

namespace Kizlo\Modules\Auth;

use InvalidArgumentException;

/** Predefined settings only; verification and event mapping never select a provider. */
final class AuthPresets
{
    /** @param array<string, mixed> $config @return array<string, mixed> */
    public static function apply(array $config): array
    {
        $presets = [
            'clerk' => ['issuer_suffix' => '', 'settings' => [
                'algorithm' => 'RS256', 'jwks_url' => '{issuer}/.well-known/jwks.json', 'audience' => '', 'authorized_parties_required' => true,
                'required_claims' => [['claim' => 'sid', 'operator' => 'nonempty_string'], ['claim' => 'sts', 'operator' => 'not_equals', 'value' => 'pending']],
                'webhook_protocol' => 'standard', 'webhook_message_id_header' => 'svix-id',
                'webhook_timestamp_header' => 'svix-timestamp', 'webhook_standard_signature_header' => 'svix-signature',
            ]],
            'kinde' => ['issuer_suffix' => '', 'settings' => [
                'algorithm' => 'RS256', 'jwks_url' => '{issuer}/.well-known/jwks', 'audience_required' => true, 'authorized_parties' => [],
                'required_claims' => [['claim' => 'gty', 'operator' => 'not_contains', 'value' => 'client_credentials']],
                'webhook_protocol' => 'jwt', 'webhook_secret' => '', 'webhook_jwks_url' => '{issuer}/.well-known/jwks',
                'webhook_verify_issuer' => false, 'webhook_verify_audience' => false, 'webhook_require_expiration' => false,
                'webhook_timestamp_claim' => 'timestamp', 'webhook_timestamp_format' => 'iso8601', 'webhook_max_age' => 259200,
                'webhook_event_id_claim' => 'event_id', 'webhook_event_subject_claim' => 'data.user.id',
                'webhook_event_time_claim' => 'event_timestamp', 'webhook_event_time_fallback_claim' => 'timestamp',
            ]],
            'auth0' => ['issuer_suffix' => '/', 'settings' => [
                'algorithm' => 'RS256', 'jwks_url' => '{issuer}/.well-known/jwks.json', 'audience_required' => true, 'authorized_parties' => [],
                'required_claims' => [['claim' => 'gty', 'operator' => 'not_equals', 'value' => 'client-credentials'], ['claim' => 'sub', 'operator' => 'not_ends_with', 'value' => '@clients']],
                'webhook_protocol' => 'header', 'webhook_required_claims' => [['claim' => 'specversion', 'operator' => 'equals', 'value' => '1.0']],
                'webhook_event_subject_claim' => 'data.object.user_id', 'webhook_event_time_claim' => 'time',
            ]],
            'supabase' => ['issuer_suffix' => '/auth/v1', 'algorithms' => ['RS256', 'ES256'], 'settings' => [
                'jwks_url' => '{issuer}/.well-known/jwks.json', 'audience' => 'authenticated', 'authorized_parties' => [],
                'untrusted_claim_prefixes' => ['user_metadata'],
                'required_claims' => [['claim' => 'role', 'operator' => 'equals', 'value' => 'authenticated'], ['claim' => 'session_id', 'operator' => 'nonempty_string']],
                'webhook_protocol' => 'header', 'webhook_event_id_source' => 'body_hash', 'webhook_event_data_claim' => '',
                'webhook_required_claims' => [['claim' => 'schema', 'operator' => 'equals', 'value' => 'auth'], ['claim' => 'table', 'operator' => 'equals', 'value' => 'users']],
                'webhook_event_types' => [
                    ['from' => 'INSERT', 'to' => 'user.created', 'subject_claim' => 'record.id', 'time_claim' => 'record.updated_at'],
                    ['from' => 'UPDATE', 'to' => 'user.updated', 'subject_claim' => 'record.id', 'time_claim' => 'record.updated_at'],
                    ['from' => 'DELETE', 'to' => 'user.deleted', 'subject_claim' => 'old_record.id', 'time_claim' => 'old_record.updated_at'],
                ],
                'webhook_event_data_fields' => [
                    'record.id', 'record.email', 'record.email_confirmed_at', 'record.phone', 'record.phone_confirmed_at',
                    'record.created_at', 'record.updated_at', 'record.deleted_at', 'record.banned_until',
                    'old_record.id', 'old_record.email', 'old_record.email_confirmed_at', 'old_record.phone', 'old_record.phone_confirmed_at',
                    'old_record.created_at', 'old_record.updated_at', 'old_record.deleted_at', 'old_record.banned_until',
                ],
            ]],
        ];
        $preset = $presets[$config['provider']] ?? null;
        if ($preset === null) return $config;
        if (isset($preset['algorithms']) && !in_array($config['algorithm'], $preset['algorithms'], true)) throw new InvalidArgumentException('Choose an algorithm supported by this preset.');
        $issuer = $config['issuer'];
        $suffix = $preset['issuer_suffix'];
        if ($suffix !== '') {
            $issuer = rtrim($issuer, '/');
            if ($suffix === '/' || !str_ends_with($issuer, $suffix)) $issuer .= $suffix;
        }
        $settings = $preset['settings'];
        foreach ($settings as $key => $value) {
            if (is_string($value)) $settings[$key] = str_replace('{issuer}', rtrim($issuer, '/'), $value);
        }
        return array_replace($config, WebhookVerification::defaults(), [
            'issuer' => $issuer, 'key_source' => 'jwks', 'public_key' => '', 'shared_secret' => '', 'subject_claim' => 'sub',
            'audience_required' => false, 'authorized_parties_required' => false, 'untrusted_claim_prefixes' => [],
        ], $settings);
    }
}
