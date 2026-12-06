<?php

namespace Kizlo\Modules\Auth;

use Kizlo\Modules\Settings\Auth\AuthSettings;
use Throwable;
use UnexpectedValueException;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;

/**
 * Provider ingress only. Customer lifecycle decisions belong to consuming integrations.
 * Not an SDK operation: providers must deliver their exact signed bytes and native headers.
 */
final class WebhookReceiver
{
    private const ROUTE = '/auth/webhooks/(?P<provider>clerk|kinde|auth0|supabase|custom)';
    private const RECEIPT_PREFIX = 'kizlo_auth_event_';

    public function register(): void
    {
        add_action('rest_api_init', function (): void {
            // Provider credentials are verified here, independently of storefront session tokens.
            register_rest_route('kizlo/v1', self::ROUTE, [
                'methods' => 'POST', 'permission_callback' => '__return_true', 'callback' => [$this, 'receive'],
            ]);
        });
        add_action('init', static function (): void {
            if (!wp_next_scheduled('kizlo_auth_webhook_cleanup')) wp_schedule_event(time() + DAY_IN_SECONDS, 'daily', 'kizlo_auth_webhook_cleanup');
        });
        add_action('kizlo_auth_webhook_cleanup', [$this, 'cleanup']);
    }

    public static function matches(WP_REST_Request $request): bool
    {
        return $request->get_method() === 'POST'
            && preg_match('#^/kizlo/v1/auth/webhooks/(clerk|kinde|auth0|supabase|custom)/?$#D', $request->get_route()) === 1;
    }

    public function receive(WP_REST_Request $request): WP_REST_Response|WP_Error
    {
        $provider = $request->get_url_params()['provider'] ?? '';
        $config = AuthSettings::load()->getData();
        if ($config['provider'] === 'disabled' || $provider !== $config['provider']) {
            return new WP_Error('kizlo_auth_webhook_disabled', 'This authentication provider is not enabled.', ['status' => 404]);
        }
        $body = $request->get_body();
        if ($body === '' || strlen($body) > 262144) return new WP_Error('kizlo_auth_webhook_size', 'The webhook body must be between 1 and 262144 bytes.', ['status' => 413]);
        try {
            $config = AuthConfiguration::normalize($config);
            $event = $this->verify($request, $config);
        } catch (KeyUnavailable $error) {
            return self::unavailable();
        } catch (Throwable $error) {
            return new WP_Error('kizlo_auth_webhook_invalid', 'Invalid provider webhook credentials or payload.', ['status' => 401]);
        }
        return $this->dispatch($event);
    }

    /** @param array<string, mixed> $config @return array<string, mixed> */
    private function verify(WP_REST_Request $request, array $config): array
    {
        $verified = WebhookVerification::verify($request, $config);
        $payload = $verified['payload'];
        JwtVerifier::assertRules($payload, $config['webhook_required_claims']);
        $id = $verified['id'] ?? ($config['webhook_event_id_source'] === 'body_hash'
            ? hash('sha256', $request->get_body()) : JwtVerifier::claim($payload, $config['webhook_event_id_claim']));
        $type = JwtVerifier::claim($payload, $config['webhook_event_type_claim']);
        $subjectPath = $config['webhook_event_subject_claim'];
        $timePath = $config['webhook_event_time_claim'];
        if ($config['webhook_event_types'] !== []) {
            $mapping = null;
            foreach ($config['webhook_event_types'] as $entry) {
                if ($entry['from'] === $type) { $mapping = $entry; break; }
            }
            if ($mapping === null) throw new UnexpectedValueException('Unsupported event type.');
            $type = $mapping['to'];
            $subjectPath = $mapping['subject_claim'] ?? $subjectPath;
            $timePath = $mapping['time_claim'] ?? $timePath;
        }
        $data = $config['webhook_event_data_claim'] === '' ? $payload : JwtVerifier::claim($payload, $config['webhook_event_data_claim']);
        if (!is_array($data)) throw new UnexpectedValueException('Expected an event data object.');
        if ($config['webhook_event_data_fields'] !== []) $data = self::filterData($data, $config['webhook_event_data_fields']);
        $subject = $subjectPath === '' ? null : JwtVerifier::claim($payload, $subjectPath);
        $occurred = $timePath === '' ? null : JwtVerifier::claim($payload, $timePath);
        if ($occurred === null && $config['webhook_event_time_fallback_claim'] !== '') $occurred = JwtVerifier::claim($payload, $config['webhook_event_time_fallback_claim']);
        if (is_int($id)) $id = (string) $id;
        if (!is_string($id) || $id === '' || strlen($id) > 256 || !is_string($type)
            || preg_match('/^[A-Za-z][A-Za-z0-9_.:\/-]{0,127}$/D', $type) !== 1 || array_is_list($payload)) {
            throw new UnexpectedValueException('Invalid event envelope.');
        }
        if ($occurred !== null && !is_string($occurred) && !is_int($occurred) && !is_float($occurred)) throw new UnexpectedValueException('Invalid event time.');
        return ['provider' => $config['provider'], 'issuer' => $config['issuer'], 'id' => $id, 'type' => $type,
            'subject' => is_string($subject) ? $subject : null, 'occurred_at' => $occurred, 'data' => $data];
    }

    /** @param array<string, mixed> $data @param list<string> $paths @return array<string, mixed> */
    private static function filterData(array $data, array $paths): array
    {
        $filtered = [];
        foreach ($paths as $path) {
            $parts = explode('.', $path);
            $source = $data;
            $target = &$filtered;
            foreach ($parts as $index => $part) {
                if ($index === count($parts) - 1) {
                    if (is_array($source) && array_key_exists($part, $source)) $target[$part] = $source[$part];
                } else {
                    if (!isset($target[$part]) || !is_array($target[$part])) $target[$part] = [];
                    $target = &$target[$part];
                    $source = is_array($source) ? ($source[$part] ?? []) : [];
                }
            }
            unset($target);
        }
        return $filtered;
    }

    /** @param array<string, mixed> $event */
    private function dispatch(array $event): WP_REST_Response|WP_Error
    {
        global $wpdb;
        $key = self::RECEIPT_PREFIX . hash('sha256', $event['provider'] . ':' . $event['issuer'] . ':' . $event['id']);
        $lock = 'kizlo_auth_' . substr(hash('sha256', $key), 0, 48);
        if ((string) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 0)', $lock)) !== '1') return self::unavailable();
        try {
            $digest = hash('sha256', wp_json_encode($event));
            $receipt = explode(':', (string) get_option($key, ''), 2);
            if ((int) $receipt[0] > time()) {
                if (($receipt[1] ?? null) !== $digest) return new WP_Error('kizlo_auth_webhook_conflict', 'The event ID was already used for a different payload.', ['status' => 409]);
                return new WP_REST_Response(['received' => true, 'duplicate' => true]);
            }
            do_action('kizlo_auth_webhook', $event);
            if (!update_option($key, (time() + 7 * DAY_IN_SECONDS) . ':' . $digest, false)) return self::unavailable();
            return new WP_REST_Response(['received' => true, 'duplicate' => false]);
        } catch (Throwable $error) {
            return self::unavailable();
        } finally {
            $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock));
        }
    }

    public function cleanup(): void
    {
        global $wpdb;
        // Receipts contain hashes and expiration times, never user payloads or credentials.
        $names = $wpdb->get_col($wpdb->prepare('SELECT option_name FROM ' . $wpdb->options
            . " WHERE option_name LIKE %s AND CAST(SUBSTRING_INDEX(option_value, ':', 1) AS UNSIGNED) <= %d LIMIT 1000",
            $wpdb->esc_like(self::RECEIPT_PREFIX) . '%', time()));
        foreach ($names as $name) {
            $receipt = explode(':', (string) get_option($name, ''), 2);
            if ((int) $receipt[0] <= time()) delete_option($name);
        }
    }

    private static function unavailable(): WP_Error
    {
        return new WP_Error('kizlo_auth_webhook_unavailable', 'Webhook processing is temporarily unavailable. Retry the event.', ['status' => 503]);
    }
}
