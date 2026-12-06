<?php

namespace Kizlo\Modules\Auth;

use InvalidArgumentException;

final class AuthConfiguration
{
    /** @return array<string, mixed> */
    public static function defaults(): array
    {
        return array_merge([
            'provider' => 'disabled',
            'issuer' => '',
            'key_source' => 'jwks',
            'jwks_url' => '',
            'public_key' => '',
            'shared_secret' => '',
            'algorithm' => 'RS256',
            'audience' => '',
            'authorized_parties' => [],
            'allowed_origins' => [],
            'clock_tolerance' => 5,
            'subject_claim' => 'sub',
            'email_claim' => 'email',
            'email_verified_claim' => 'email_verified',
            'first_name_claim' => 'given_name',
            'last_name_claim' => 'family_name',
            'required_claims' => [],
            'audience_required' => false,
            'authorized_parties_required' => false,
            'untrusted_claim_prefixes' => [],
            'webhook_secret' => '',
        ], WebhookVerification::defaults());
    }

    /** @param array<string, mixed> $input @return array<string, mixed> */
    public static function normalize(array $input): array
    {
        $config = self::defaults();
        foreach ($input as $key => $value) {
            if (!array_key_exists($key, $config)) throw new InvalidArgumentException("Unknown authentication setting: {$key}.");
            if (is_string($config[$key])) {
                if (!is_string($value)) throw new InvalidArgumentException("{$key} must be a string.");
                $config[$key] = in_array($key, ['shared_secret', 'webhook_secret', 'webhook_signature_prefix', 'webhook_token_prefix'], true) ? $value : trim($value);
            } else {
                $config[$key] = $value;
            }
        }
        if (!in_array($config['provider'], ['disabled', 'clerk', 'kinde', 'auth0', 'supabase', 'custom'], true)) {
            throw new InvalidArgumentException('Choose a supported authentication provider.');
        }
        $config = AuthPresets::apply($config);
        foreach (['audience_required', 'authorized_parties_required'] as $key) {
            if (!is_bool($config[$key])) throw new InvalidArgumentException("{$key} must be a boolean.");
        }
        if ($config['provider'] !== 'disabled') WebhookVerification::validate($config);
        if (!in_array($config['key_source'], ['jwks', 'public_key', 'shared_secret'], true)) throw new InvalidArgumentException('Choose JWKS, a public key, or a shared secret.');
        if (!in_array($config['algorithm'], ['RS256', 'ES256', 'HS256', 'HS384', 'HS512'], true)) throw new InvalidArgumentException('Choose a supported JWT signing algorithm.');
        if (str_starts_with($config['algorithm'], 'HS') !== ($config['key_source'] === 'shared_secret')) {
            throw new InvalidArgumentException('HMAC algorithms require a shared secret; RS256 and ES256 require public keys.');
        }
        if (!is_int($config['clock_tolerance']) || $config['clock_tolerance'] < 0 || $config['clock_tolerance'] > 60) {
            throw new InvalidArgumentException('Clock tolerance must be between 0 and 60 seconds.');
        }
        foreach (['subject_claim', 'email_claim', 'email_verified_claim', 'first_name_claim', 'last_name_claim'] as $key) {
            if (!self::isClaimPath($config[$key])) throw new InvalidArgumentException("{$key} must be a dotted claim path or an HTTP(S) claim name.");
        }
        foreach (['allowed_origins', 'authorized_parties'] as $key) {
            if (!is_array($config[$key]) || !array_is_list($config[$key])) throw new InvalidArgumentException("{$key} must be a list of origins.");
            foreach ($config[$key] as $origin) self::assertOrigin($origin);
            $config[$key] = array_values(array_unique($config[$key]));
        }
        self::validateRules($config['required_claims']);
        if (!is_array($config['untrusted_claim_prefixes']) || !array_is_list($config['untrusted_claim_prefixes']) || count($config['untrusted_claim_prefixes']) > 32) throw new InvalidArgumentException('Configure at most 32 untrusted claim prefixes.');
        foreach ($config['untrusted_claim_prefixes'] as $prefix) {
            if (!self::isClaimPath($prefix)) throw new InvalidArgumentException('Use claim paths for untrusted prefixes.');
            foreach (['email_claim', 'email_verified_claim'] as $key) {
                if ($config[$key] === $prefix || str_starts_with($config[$key], $prefix . '.')) throw new InvalidArgumentException('Email identity cannot use an untrusted claim prefix.');
            }
        }
        if ($config['provider'] === 'disabled') return $config;
        self::assertHttpsUrl($config['issuer']);
        if ($config['audience_required'] && $config['audience'] === '') throw new InvalidArgumentException('Configure the required API audience.');
        if ($config['authorized_parties_required'] && $config['authorized_parties'] === []) throw new InvalidArgumentException('Configure the required authorized parties.');
        self::validateKey($config);
        return $config;
    }

    public static function validateRules(mixed $rules): void
    {
        if (!is_array($rules) || !array_is_list($rules) || count($rules) > 20) {
            throw new InvalidArgumentException('Configure at most 20 required claims.');
        }
        foreach ($rules as $rule) {
            if (!is_array($rule) || !self::isClaimPath($rule['claim'] ?? null)
                || !in_array($rule['operator'] ?? null, ['present', 'nonempty_string', 'equals', 'not_equals', 'one_of', 'contains', 'not_contains', 'not_ends_with'], true)) {
                throw new InvalidArgumentException('Each claim rule needs a claim path and a supported operator.');
            }
            if (!in_array($rule['operator'], ['present', 'nonempty_string'], true) && !array_key_exists('value', $rule)) throw new InvalidArgumentException('The claim rule needs a value.');
            if (in_array($rule['operator'], ['equals', 'not_equals'], true) && !is_scalar($rule['value']) && $rule['value'] !== null) throw new InvalidArgumentException('Claim equality requires a scalar value.');
            if ($rule['operator'] === 'one_of' && (!is_array($rule['value']) || !array_is_list($rule['value']) || $rule['value'] === [])) {
                throw new InvalidArgumentException('one_of requires a nonempty list.');
            }
            if (in_array($rule['operator'], ['contains', 'not_contains', 'not_ends_with'], true) && (!is_string($rule['value']) || $rule['value'] === '')) throw new InvalidArgumentException('Claim membership and suffix rules require a nonempty string.');
        }
    }

    /** @param array<string, mixed> $config */
    public static function validateKey(array $config): void
    {
        if (!in_array($config['key_source'], ['jwks', 'public_key', 'shared_secret'], true)
            || !in_array($config['algorithm'], ['RS256', 'ES256', 'HS256', 'HS384', 'HS512'], true)
            || (str_starts_with($config['algorithm'], 'HS') !== ($config['key_source'] === 'shared_secret'))) {
            throw new InvalidArgumentException('Choose a matching signing algorithm and verification key source.');
        }
        if ($config['key_source'] === 'shared_secret') {
            $minimum = match ($config['algorithm']) {
                'HS256' => 32, 'HS384' => 48, 'HS512' => 64,
                default => throw new InvalidArgumentException('Choose an HMAC signing algorithm for a shared secret.'),
            };
            if (strlen($config['shared_secret']) < $minimum || strlen($config['shared_secret']) > 4096
                || trim($config['shared_secret']) === '' || str_contains($config['shared_secret'], '-----BEGIN ')) {
                throw new InvalidArgumentException("Enter a nonblank signing secret between {$minimum} and 4096 bytes, not a PEM key.");
            }
        } elseif ($config['key_source'] === 'jwks') {
            self::assertHttpsUrl($config['jwks_url']);
        } else {
            $key = openssl_pkey_get_public($config['public_key']);
            if ($key === false) throw new InvalidArgumentException('Enter a valid PEM public key.');
            $details = openssl_pkey_get_details($key);
            if ($details === false || ($config['algorithm'] === 'RS256' && ($details['type'] !== OPENSSL_KEYTYPE_RSA || $details['bits'] < 2048))
                || ($config['algorithm'] === 'ES256' && ($details['type'] !== OPENSSL_KEYTYPE_EC || ($details['ec']['curve_name'] ?? '') !== 'prime256v1'))) {
                throw new InvalidArgumentException('The public key must match the configured algorithm (RSA 2048+ or P-256).');
            }
        }
    }

    public static function isClaimPath(mixed $path): bool
    {
        if (!is_string($path)) return false;
        if (preg_match('/^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/D', $path) === 1) return true;
        return filter_var($path, FILTER_VALIDATE_URL) !== false
            && in_array(parse_url($path, PHP_URL_SCHEME), ['http', 'https'], true)
            && parse_url($path, PHP_URL_USER) === null && parse_url($path, PHP_URL_PASS) === null
            && parse_url($path, PHP_URL_QUERY) === null && parse_url($path, PHP_URL_FRAGMENT) === null;
    }

    public static function assertHttpsUrl(mixed $url): void
    {
        if (!is_string($url) || !filter_var($url, FILTER_VALIDATE_URL) || parse_url($url, PHP_URL_SCHEME) !== 'https'
            || parse_url($url, PHP_URL_USER) !== null || parse_url($url, PHP_URL_PASS) !== null
            || parse_url($url, PHP_URL_FRAGMENT) !== null || parse_url($url, PHP_URL_QUERY) !== null) {
            throw new InvalidArgumentException('Use an HTTPS URL without credentials, a query, or a fragment.');
        }
    }

    private static function assertOrigin(mixed $origin): void
    {
        if (!is_string($origin) || !filter_var($origin, FILTER_VALIDATE_URL)) throw new InvalidArgumentException('Enter a valid frontend origin.');
        $parts = parse_url($origin);
        $local = in_array($parts['host'] ?? '', ['localhost', '127.0.0.1', '[::1]'], true);
        if (!is_array($parts) || (($parts['scheme'] ?? '') !== 'https' && !($local && ($parts['scheme'] ?? '') === 'http'))
            || isset($parts['user'], $parts['pass']) || isset($parts['user']) || isset($parts['query']) || isset($parts['fragment'])
            || ($parts['path'] ?? '') !== '') throw new InvalidArgumentException('Use an exact HTTPS origin, or HTTP localhost, without a path.');
    }
}
