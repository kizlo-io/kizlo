<?php

namespace Kizlo\WooCommerce\Modules\Presentation;

use InvalidArgumentException;
use WP_REST_Request;

/** Translate final Kizlo request fields before WooCommerce performs its normal validation. */
final class Requests
{
    public static function arguments(array $args, string $route): array
    {
        foreach (['billing_address', 'shipping_address'] as $name) {
            if (!isset($args[$name]['properties'])) continue;
            $properties = &$args[$name]['properties'];
            $additional = [];
            foreach ($properties as $id => $schema) {
                if (str_contains($id, '/') && $id !== 'kizlo/tax-id') $additional[$id] = array_replace($schema, ['required' => false]);
            }
            $properties['additional_fields'] = ['type' => 'object', 'properties' => $additional, 'additionalProperties' => ['type' => ['string', 'boolean']]];
            if ($name === 'billing_address') $properties['tax_id'] = ['type' => 'string'];
            unset($properties);
        }
        if (str_starts_with($route, '/products/(?P<')) $args['recommendations'] = ['type' => 'boolean'];
        if (str_starts_with($route, '/checkout')) {
            foreach (['success_path', 'cancel_path'] as $key) $args[$key] = ['type' => 'string', 'pattern' => '^/(?![/\\\\])'];
            if (isset($args['payment_method'])) unset($args['payment_method']['enum']);
        }
        return $args;
    }

    public static function normalize(WP_REST_Request $request): void
    {
        foreach (['billing_address', 'shipping_address'] as $key) {
            $address = $request->get_param($key);
            if (!is_array($address)) continue;
            if ($key === 'shipping_address' && array_key_exists('kizlo/tax-id', $address)) throw new InvalidArgumentException('Tax ID is a billing-only field.');
            $additional = $address['additional_fields'] ?? [];
            foreach ($additional as $id => $value) {
                if (array_key_exists($id, $address) || $id === 'kizlo/tax-id') throw new InvalidArgumentException('Supply each registered address field once; use billing_address.tax_id for Tax ID.');
                $address[$id] = $value;
            }
            if (array_key_exists('tax_id', $address)) {
                if ($key !== 'billing_address' || array_key_exists('kizlo/tax-id', $address)) throw new InvalidArgumentException('Tax ID belongs only in billing_address.tax_id.');
                $address['kizlo/tax-id'] = $address['tax_id'];
            }
            unset($address['additional_fields'], $address['tax_id']);
            $request->set_param($key, $address);
        }
        $extensions = $request->get_param('extensions') ?? [];
        foreach (['success_path', 'cancel_path'] as $key) {
            $value = $request->get_param($key);
            if ($value === null) continue;
            if (!is_string($value) || preg_match('#^/(?![/\\\\])#', $value) !== 1) throw new InvalidArgumentException('Checkout redirect paths must be relative paths starting with one slash.');
            if (!is_array($extensions) || (isset($extensions['kizlo']) && !is_array($extensions['kizlo']))) throw new InvalidArgumentException('Checkout extensions must be objects.');
            $extensions['kizlo'][$key] = $value;
            $request->set_param('extensions', $extensions);
        }
    }
}
