<?php

namespace Kizlo\Modules\Auth;

use Firebase\JWT\JWT;
use InvalidArgumentException;
use StandardWebhooks\Webhook;
use UnexpectedValueException;
use WP_REST_Request;

final class WebhookVerification
{
    /** @return array<string, mixed> */
    public static function defaults(): array
    {
        return [
            'webhook_protocol' => '',
            'webhook_message_id_header' => 'webhook-id',
            'webhook_timestamp_header' => 'webhook-timestamp',
            'webhook_standard_signature_header' => 'webhook-signature',
            'webhook_hmac_algorithm' => 'sha256',
            'webhook_signature_header' => 'x-webhook-signature',
            'webhook_signature_encoding' => 'hex',
            'webhook_signature_prefix' => '',
            'webhook_secret_encoding' => 'raw',
            'webhook_token_header' => 'authorization',
            'webhook_token_prefix' => 'Bearer ',
            'webhook_key_source' => 'jwks',
            'webhook_algorithm' => 'RS256',
            'webhook_jwks_url' => '',
            'webhook_public_key' => '',
            'webhook_issuer' => '',
            'webhook_verify_issuer' => true,
            'webhook_verify_audience' => true,
            'webhook_require_expiration' => true,
            'webhook_clock_tolerance' => 5,
            'webhook_timestamp_claim' => '',
            'webhook_required_claims' => [],
            'webhook_event_id_source' => 'payload',
            'webhook_event_types' => [],
            'webhook_event_data_fields' => [],
            'webhook_event_time_fallback_claim' => '',
            'webhook_audience' => '',
            'webhook_event_id_claim' => 'id',
            'webhook_event_type_claim' => 'type',
            'webhook_event_data_claim' => 'data',
            'webhook_event_subject_claim' => 'data.id',
            'webhook_event_time_claim' => 'timestamp',
            'webhook_timestamp_format' => 'unix',
            'webhook_max_age' => 300,
        ];
    }

    /** @param array<string, mixed> $config */
    public static function validate(array $config): void
    {
        if (!in_array($config['webhook_protocol'], ['standard', 'hmac', 'jwt', 'header'], true)) throw new InvalidArgumentException('Choose the custom provider webhook verification protocol.');
        foreach (['webhook_event_id_claim', 'webhook_event_type_claim', 'webhook_event_data_claim', 'webhook_event_subject_claim', 'webhook_event_time_claim', 'webhook_event_time_fallback_claim', 'webhook_timestamp_claim'] as $key) {
            $optional = in_array($key, ['webhook_event_data_claim', 'webhook_event_subject_claim', 'webhook_event_time_claim', 'webhook_event_time_fallback_claim', 'webhook_timestamp_claim'], true)
                || ($key === 'webhook_event_id_claim' && ($config['webhook_protocol'] === 'standard' || $config['webhook_event_id_source'] === 'body_hash'));
            if (!($optional && $config[$key] === '') && !AuthConfiguration::isClaimPath($config[$key])) throw new InvalidArgumentException("{$key} must be a claim path.");
        }
        if (!is_int($config['webhook_max_age']) || $config['webhook_max_age'] < 60 || $config['webhook_max_age'] > 3 * DAY_IN_SECONDS
            || !in_array($config['webhook_timestamp_format'], ['unix', 'iso8601'], true)) throw new InvalidArgumentException('Choose a timestamp format and a webhook age between 60 and 259200 seconds.');
        if (in_array($config['webhook_protocol'], ['hmac', 'jwt'], true) && $config['webhook_timestamp_claim'] === '' && $config['webhook_event_time_claim'] === '') throw new InvalidArgumentException('Signed custom webhooks require a timestamp claim.');
        foreach (['webhook_verify_issuer', 'webhook_verify_audience', 'webhook_require_expiration'] as $key) {
            if (!is_bool($config[$key])) throw new InvalidArgumentException("{$key} must be a boolean.");
        }
        if (!is_int($config['webhook_clock_tolerance']) || $config['webhook_clock_tolerance'] < 0 || $config['webhook_clock_tolerance'] > 60) throw new InvalidArgumentException('Webhook clock tolerance must be between 0 and 60 seconds.');
        if (!in_array($config['webhook_event_id_source'], ['payload', 'body_hash'], true)) throw new InvalidArgumentException('Choose a payload event ID or body hash.');
        AuthConfiguration::validateRules($config['webhook_required_claims']);
        if (!is_array($config['webhook_event_types']) || !array_is_list($config['webhook_event_types']) || count($config['webhook_event_types']) > 64) throw new InvalidArgumentException('Configure at most 64 event mappings.');
        $types = [];
        foreach ($config['webhook_event_types'] as $entry) {
            if (!is_array($entry) || !is_string($entry['from'] ?? null) || $entry['from'] === '' || strlen($entry['from']) > 128
                || !is_string($entry['to'] ?? null) || preg_match('/^[A-Za-z][A-Za-z0-9_.:\/-]{0,127}$/D', $entry['to']) !== 1
                || in_array($entry['from'], $types, true)) throw new InvalidArgumentException('Each event mapping requires a unique source and a valid destination type.');
            $types[] = $entry['from'];
            foreach (['subject_claim', 'time_claim'] as $key) {
                if (isset($entry[$key]) && $entry[$key] !== '' && !AuthConfiguration::isClaimPath($entry[$key])) throw new InvalidArgumentException('Use claim paths for event overrides.');
            }
        }
        if (!is_array($config['webhook_event_data_fields']) || !array_is_list($config['webhook_event_data_fields']) || count($config['webhook_event_data_fields']) > 64) throw new InvalidArgumentException('Configure at most 64 allowed data fields.');
        foreach ($config['webhook_event_data_fields'] as $path) {
            if (!is_string($path) || preg_match('/^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/D', $path) !== 1 || substr_count($path, '.') > 8) throw new InvalidArgumentException('Use dotted paths for allowed data fields.');
        }
        if ($config['webhook_protocol'] === 'standard') {
            self::assertStandardSecret($config['webhook_secret']);
            foreach (['webhook_message_id_header', 'webhook_timestamp_header', 'webhook_standard_signature_header'] as $key) self::assertHeader($config[$key]);
            if (count(array_unique(array_map('strtolower', [$config['webhook_message_id_header'], $config['webhook_timestamp_header'], $config['webhook_standard_signature_header']]))) !== 3) throw new InvalidArgumentException('Choose three distinct Standard Webhooks headers.');
        }
        if ($config['webhook_protocol'] === 'hmac') {
            self::assertHeader($config['webhook_signature_header']);
            self::assertPrefix($config['webhook_signature_prefix']);
            if (!in_array($config['webhook_hmac_algorithm'], ['sha256', 'sha384', 'sha512'], true)
                || !in_array($config['webhook_signature_encoding'], ['hex', 'base64'], true)
                || !in_array($config['webhook_secret_encoding'], ['raw', 'base64'], true)) throw new InvalidArgumentException('Choose the HMAC algorithm, signature encoding, and secret encoding.');
            $secret = self::hmacSecret($config);
            $minimum = match ($config['webhook_hmac_algorithm']) { 'sha384' => 48, 'sha512' => 64, default => 32 };
            if (strlen($secret) < $minimum || strlen($secret) > 4096 || trim($secret) === '') throw new InvalidArgumentException("The HMAC webhook secret must contain at least {$minimum} bytes.");
        }
        if ($config['webhook_protocol'] === 'header') {
            self::assertHeader($config['webhook_token_header']);
            self::assertPrefix($config['webhook_token_prefix']);
            if (strlen($config['webhook_secret']) < 32 || strlen($config['webhook_secret']) > 512
                || preg_match('/[\x00-\x20\x7f]/', $config['webhook_secret'])) throw new InvalidArgumentException('Use a webhook header secret of 32 to 512 characters without spaces.');
        }
        if ($config['webhook_protocol'] === 'jwt') {
            if ($config['webhook_verify_issuer']) AuthConfiguration::assertHttpsUrl($config['webhook_issuer']);
            if ($config['webhook_verify_audience'] && $config['webhook_audience'] === '') throw new InvalidArgumentException('Enter the intended webhook JWT audience.');
            AuthConfiguration::validateKey(self::jwtConfig($config));
        }
    }

    public static function assertStandardSecret(string $secret): void
    {
        $secret = str_starts_with($secret, 'whsec_') ? substr($secret, 6) : $secret;
        $decoded = base64_decode($secret, true);
        if ($decoded === false || strlen($decoded) < 32 || strlen($decoded) > 512) throw new InvalidArgumentException('Enter the base64 Standard Webhooks signing secret.');
    }

    /** @param array<string, mixed> $config @return array{payload: array<string, mixed>, id: ?string} */
    private static function verifyStandard(WP_REST_Request $request, array $config): array
    {
        $id = $request->get_header($config['webhook_message_id_header']);
        $timestamp = $request->get_header($config['webhook_timestamp_header']);
        $signature = $request->get_header($config['webhook_standard_signature_header']);
        if (!is_string($timestamp) || !ctype_digit($timestamp) || !is_string($signature)
            || preg_match('/^v1,[A-Za-z0-9+\/=]+(?: v1,[A-Za-z0-9+\/=]+)*$/D', $signature) !== 1) throw new UnexpectedValueException('Invalid signature headers.');
        (new Webhook($config['webhook_secret']))->verify($request->get_body(), [
            'webhook-id' => $id, 'webhook-timestamp' => $timestamp, 'webhook-signature' => $signature,
        ]);
        return ['payload' => self::json($request->get_body()), 'id' => $id];
    }

    /** @param array<string, mixed> $config @return array{payload: array<string, mixed>, id: ?string} */
    public static function verify(WP_REST_Request $request, array $config): array
    {
        $body = $request->get_body();
        if ($config['webhook_protocol'] === 'standard') return self::verifyStandard($request, $config);
        if ($config['webhook_protocol'] === 'hmac') {
            $signature = (string) $request->get_header($config['webhook_signature_header']);
            $bytes = hash_hmac($config['webhook_hmac_algorithm'], $body, self::hmacSecret($config), true);
            $expected = $config['webhook_signature_prefix'] . ($config['webhook_signature_encoding'] === 'hex' ? bin2hex($bytes) : base64_encode($bytes));
            if (!hash_equals($expected, $signature)) throw new UnexpectedValueException('Invalid HMAC signature.');
            $payload = self::json($body);
        } elseif ($config['webhook_protocol'] === 'jwt') {
            $keyConfig = self::jwtConfig($config);
            $key = KeyStore::forToken($body, $keyConfig);
            $previousLeeway = JWT::$leeway;
            try {
                JWT::$leeway = $config['webhook_clock_tolerance'];
                $payload = self::json(json_encode(JWT::decode($body, $key), JSON_THROW_ON_ERROR));
            } finally {
                JWT::$leeway = $previousLeeway;
            }
            $audience = $payload['aud'] ?? null;
            if (($config['webhook_verify_issuer'] && ($payload['iss'] ?? null) !== $config['webhook_issuer'])
                || (($config['webhook_require_expiration'] || array_key_exists('exp', $payload)) && !is_int($payload['exp'] ?? null))
                || ($config['webhook_verify_audience'] && !in_array($config['webhook_audience'], is_array($audience) ? $audience : [$audience], true))) throw new UnexpectedValueException('Invalid webhook JWT issuer, expiration, or audience.');
        } elseif ($config['webhook_protocol'] === 'header') {
            if (!hash_equals($config['webhook_token_prefix'] . $config['webhook_secret'], (string) $request->get_header($config['webhook_token_header']))) throw new UnexpectedValueException('Invalid webhook header credentials.');
            $payload = self::json($body);
        } else {
            throw new UnexpectedValueException('Configure a webhook verification protocol.');
        }
        if (in_array($config['webhook_protocol'], ['hmac', 'jwt'], true)) {
            $value = JwtVerifier::claim($payload, $config['webhook_timestamp_claim'] !== '' ? $config['webhook_timestamp_claim'] : $config['webhook_event_time_claim']);
            $timestamp = $config['webhook_timestamp_format'] === 'unix'
                ? (is_int($value) ? $value : (is_string($value) && ctype_digit($value) ? (int) $value : false))
                : (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/D', $value) ? strtotime($value) : false);
            if ($timestamp === false || $timestamp > time() + 300 || $timestamp < time() - $config['webhook_max_age']) throw new UnexpectedValueException('Invalid or stale webhook timestamp.');
        }
        return ['payload' => $payload, 'id' => null];
    }

    /** @param array<string, mixed> $config @return array<string, mixed> */
    private static function jwtConfig(array $config): array
    {
        return ['algorithm' => $config['webhook_algorithm'], 'key_source' => $config['webhook_key_source'],
            'jwks_url' => $config['webhook_jwks_url'], 'public_key' => $config['webhook_public_key'], 'shared_secret' => $config['webhook_secret']];
    }

    /** @param array<string, mixed> $config */
    private static function hmacSecret(array $config): string
    {
        $secret = $config['webhook_secret_encoding'] === 'base64' ? base64_decode($config['webhook_secret'], true) : $config['webhook_secret'];
        if ($secret === false) throw new InvalidArgumentException('Enter a valid base64 HMAC webhook secret.');
        return $secret;
    }

    /** @return array<string, mixed> */
    private static function json(string $body): array
    {
        $payload = json_decode($body, true, 32, JSON_THROW_ON_ERROR);
        if (!is_array($payload) || array_is_list($payload)) throw new UnexpectedValueException('Expected a JSON event object.');
        return $payload;
    }

    private static function assertHeader(string $name): void
    {
        if (preg_match('/^[A-Za-z][A-Za-z0-9_-]{0,63}$/D', $name) !== 1
            || in_array(strtolower($name), ['cookie', 'set-cookie', 'host', 'content-length', 'transfer-encoding', 'connection'], true)) throw new InvalidArgumentException('Choose a dedicated webhook authentication header.');
    }

    private static function assertPrefix(string $prefix): void
    {
        if (strlen($prefix) > 64 || preg_match('/[\x00-\x1f\x7f]/', $prefix)) throw new InvalidArgumentException('Header prefixes cannot contain control characters.');
    }
}
