<?php

namespace Kizlo\Modules\Settings\Auth;

use Kizlo\Modules\Auth\AuthConfiguration;
use WP_REST_Request;
use WP_REST_Response;

final class AuthSettingsService
{
    public function register(): void
    {
        kizlo_register_route([
            'id' => 'kizlo.settings.auth',
            'operation' => 'update',
            'method' => 'PUT',
            'route' => '/settings/auth',
            'summary' => 'Configure external JWT authentication',
            'input' => self::schema(),
            'responses' => ['200' => ['body' => self::schema(true)]],
            'callback' => static function (WP_REST_Request $request): WP_REST_Response {
                $settings = AuthSettings::load();
                $input = $request->get_json_params();
                $data = AuthConfiguration::normalize(array_replace($settings->getData(), $input));
                $settings->setData($data)->save();
                return new WP_REST_Response($settings->getData());
            },
        ]);
    }

    /** @return array<string, mixed> */
    public static function schema(bool $response = false): array
    {
        $properties = [];
        foreach (AuthConfiguration::defaults() as $key => $default) {
            $properties[$key] = match ($key) {
                'provider' => ['type' => 'string', 'enum' => ['disabled', 'clerk', 'kinde', 'auth0', 'supabase', 'custom']],
                'key_source' => ['type' => 'string', 'enum' => ['jwks', 'public_key', 'shared_secret']],
                'algorithm' => ['type' => 'string', 'enum' => ['RS256', 'ES256', 'HS256', 'HS384', 'HS512']],
                'webhook_protocol' => ['type' => 'string', 'enum' => ['', 'standard', 'hmac', 'jwt', 'header']],
                'webhook_hmac_algorithm' => ['type' => 'string', 'enum' => ['sha256', 'sha384', 'sha512']],
                'webhook_signature_encoding' => ['type' => 'string', 'enum' => ['hex', 'base64']],
                'webhook_secret_encoding' => ['type' => 'string', 'enum' => ['raw', 'base64']],
                'webhook_key_source' => ['type' => 'string', 'enum' => ['jwks', 'public_key', 'shared_secret']],
                'webhook_algorithm' => ['type' => 'string', 'enum' => ['RS256', 'ES256', 'HS256', 'HS384', 'HS512']],
                'webhook_timestamp_format' => ['type' => 'string', 'enum' => ['unix', 'iso8601']],
                'webhook_max_age' => ['type' => 'integer', 'minimum' => 60, 'maximum' => 259200],
                'webhook_clock_tolerance' => ['type' => 'integer', 'minimum' => 0, 'maximum' => 60],
                'audience_required', 'authorized_parties_required', 'webhook_verify_issuer', 'webhook_verify_audience', 'webhook_require_expiration' => ['type' => 'boolean'],
                'webhook_event_id_source' => ['type' => 'string', 'enum' => ['payload', 'body_hash']],
                'webhook_event_types' => ['type' => 'array', 'maxItems' => 64, 'items' => ['type' => 'object', 'properties' => [
                    'from' => ['type' => 'string', 'required' => true], 'to' => ['type' => 'string', 'required' => true],
                    'subject_claim' => ['type' => 'string'], 'time_claim' => ['type' => 'string'],
                ]]],
                'clock_tolerance' => ['type' => 'integer', 'minimum' => 0, 'maximum' => 60],
                'allowed_origins', 'authorized_parties', 'untrusted_claim_prefixes', 'webhook_event_data_fields' => ['type' => 'array', 'items' => ['type' => 'string']],
                'required_claims', 'webhook_required_claims' => ['type' => 'array', 'maxItems' => 20, 'items' => [
                    'type' => 'object',
                    'properties' => [
                        'claim' => ['type' => 'string', 'required' => true],
                        'operator' => ['type' => 'string', 'required' => true, 'enum' => ['present', 'nonempty_string', 'equals', 'not_equals', 'one_of', 'contains', 'not_contains', 'not_ends_with']],
                        'value' => ['nullable' => true, 'anyOf' => [
                            ['type' => 'string'], ['type' => 'number'], ['type' => 'boolean'],
                            ['type' => 'array', 'items' => ['nullable' => true, 'anyOf' => [
                                ['type' => 'string'], ['type' => 'number'], ['type' => 'boolean'],
                            ]]],
                        ]],
                    ],
                ]],
                default => ['type' => 'string'],
            };
            if ($response) $properties[$key]['required'] = true;
        }
        return ['type' => 'object', 'properties' => $properties, 'additionalProperties' => false];
    }
}
