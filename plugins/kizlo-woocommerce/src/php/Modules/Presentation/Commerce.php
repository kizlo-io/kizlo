<?php

namespace Kizlo\WooCommerce\Modules\Presentation;

use Kizlo\Modules\Presentation\Content;

/** Final storefront responses. Opaque extension and custom-field keys are never renamed. */
final class Commerce
{
    /** Woo mixes arrays and stdClass in structural records; retain opaque plugin JSON as supplied. */
    public static function native(mixed $value): mixed
    {
        if (!is_array($value) && !$value instanceof \stdClass) return $value;
        $result = (array) $value;
        foreach ($result as $key => $entry) {
            if (in_array($key, ['custom', 'schema', 'meta_data', 'required', 'hidden'], true)) continue;
            if ($key === 'extensions') {
                $extensions = (array) $entry;
                if (isset($extensions['kizlo'])) $extensions['kizlo'] = self::native($extensions['kizlo']);
                $result[$key] = $extensions;
            } else $result[$key] = self::native($entry);
        }
        return $result;
    }

    /** @return array<string, mixed> */
    private static function pick(array|object $data, array $keys): array
    {
        return array_intersect_key((array) $data, array_flip($keys));
    }

    private static function extensions(array $data): array
    {
        $extensions = (array) ($data['extensions'] ?? []);
        $kizlo = (array) ($extensions['kizlo'] ?? []);
        unset($extensions['kizlo']);
        return [$extensions, $kizlo];
    }

    private static function timestamp(?string $date): ?int
    {
        if (!$date) return null;
        $time = strtotime($date . (preg_match('/(?:Z|[+-]\d\d:\d\d)$/', $date) ? '' : 'Z'));
        return $time === false ? null : $time * 1000;
    }

    private static function number(mixed $value): int|float|null
    {
        return $value === null ? null : (is_numeric($value) ? $value + 0 : 0);
    }

    private static function object(mixed $value): object
    {
        return (object) (is_object($value) || (is_array($value) && !array_is_list($value)) ? $value : []);
    }

    private static function fields(mixed $value): object
    {
        return (object) array_filter((array) self::object($value), static fn($entry): bool => is_string($entry) || is_bool($entry));
    }

    private static function images(array $images): array
    {
        return array_map(static fn(array $image): array => ['type' => 'image'] + self::pick($image, ['id', 'src', 'srcset', 'name', 'alt']), $images);
    }

    public static function currency(array|object $data): array
    {
        return self::pick((array) $data, ['currency_code', 'currency_symbol', 'currency_prefix', 'currency_suffix', 'currency_minor_unit', 'currency_decimal_separator', 'currency_thousand_separator']);
    }

    private static function prices(array|object $data, ?bool $onSale = null): array
    {
        $data = (array) $data;
        $data['price_range'] = (array) ($data['price_range'] ?? []);
        return [
            'price' => self::number($data['price']), 'regular_price' => self::number($data['regular_price']),
            'sale_price' => ($onSale ?? ($data['sale_price'] !== '' && $data['sale_price'] !== $data['regular_price'])) ? self::number($data['sale_price']) : null,
            'price_range' => empty($data['price_range']) ? null : [
                'min_amount' => self::number($data['price_range']['min_amount']), 'max_amount' => self::number($data['price_range']['max_amount']),
            ],
        ];
    }

    public static function address(array $address, bool $billing = false): array
    {
        $keys = ['first_name', 'last_name', 'company', 'address_1', 'address_2', 'city', 'state', 'postcode', 'country', 'phone'];
        if ($billing) $keys[] = 'email';
        $result = array_replace(array_fill_keys($keys, ''), self::pick($address, $keys));
        $additional = array_filter(array_diff_key($address, array_flip([...$keys, 'additional_fields'])), static fn($value): bool => is_string($value) || is_bool($value));
        $additional = array_replace($additional, (array) self::fields($address['additional_fields'] ?? []));
        if ($billing) $result['tax_id'] = is_string($additional['kizlo/tax-id'] ?? null) ? $additional['kizlo/tax-id'] : '';
        unset($additional['kizlo/tax-id']);
        $result['additional_fields'] = self::object($additional);
        return $result;
    }

    private static function totals(array $totals): array
    {
        $result = [];
        foreach (['total_items' => 'items_total', 'total_items_tax' => 'items_tax_total', 'total_fees' => 'fees_total', 'total_fees_tax' => 'fees_tax_total',
            'total_discount' => 'discount_total', 'total_discount_tax' => 'discount_tax_total', 'total_shipping' => 'shipping_total',
            'total_shipping_tax' => 'shipping_tax_total', 'total_price' => 'total', 'total_tax' => 'tax_total'] as $source => $target) {
            $result[$target] = self::number($totals[$source]);
        }
        $result['tax_lines'] = array_map(static fn(array $line): array => self::pick($line, ['name', 'rate']) + ['price' => self::number($line['price'])], $totals['tax_lines']);
        return $result;
    }

    private static function coupons(array $coupons): array
    {
        return array_map(static fn(array $coupon): array => self::pick($coupon, ['code', 'discount_type']) + ['totals' => [
            'discount' => self::number($coupon['totals']['total_discount']), 'discount_tax' => self::number($coupon['totals']['total_discount_tax']),
        ]], $coupons);
    }

    private static function fees(array $fees): array
    {
        return array_map(static fn(array $fee): array => ['id' => $fee['key'], 'name' => $fee['name'],
            'totals' => ['total' => self::number($fee['totals']['total']), 'tax' => self::number($fee['totals']['total_tax'])]], $fees);
    }

    public static function cart(array $data): array
    {
        [$extensions, $kizlo] = self::extensions($data);
        return self::pick($data, ['items_weight', 'needs_payment', 'needs_shipping', 'has_calculated_shipping', 'payment_requirements', 'errors']) + [
            'items' => array_map(self::cartItem(...), $data['items']), 'item_count' => $data['items_count'],
            'billing_address' => self::address($data['billing_address'], true), 'shipping_address' => self::address($data['shipping_address']),
            'shipping_packages' => array_map(static fn(array $package): array => [
                'id' => $package['package_id'], 'name' => $package['name'], 'destination' => $package['destination'], 'items' => $package['items'],
                'rates' => array_map(static fn(array $rate): array => self::pick($rate, ['name', 'description', 'delivery_time', 'method_id', 'instance_id', 'selected']) + [
                    'id' => $rate['rate_id'], 'price' => self::number($rate['price']), 'taxes' => self::number($rate['taxes']), 'metadata' => $rate['meta_data'],
                ], $package['shipping_rates']),
            ], $data['shipping_rates']),
            'coupons' => self::coupons($data['coupons']), 'fees' => self::fees($data['fees']),
            'cross_sells' => array_map(self::productSummary(...), $data['cross_sells']),
            'payment_methods' => array_values(array_filter($kizlo['payment_methods'] ?? [], static fn($method): bool => is_array($method)
                && is_string($method['id'] ?? null) && is_string($method['title'] ?? null) && is_string($method['description'] ?? null)
                && (is_int($method['order'] ?? null) || is_float($method['order'] ?? null)) && is_bool($method['enabled'] ?? null))),
            'totals' => self::totals($data['totals']), 'currency_format' => self::currency($data['totals']), 'extensions' => self::object($extensions),
        ];
    }

    private static function selectedAttributes(array $variations): array
    {
        return array_map(static fn(array $attribute): array => ['name' => $attribute['attribute'], 'attribute' => $attribute['raw_attribute'], 'value' => $attribute['value']], $variations);
    }

    private static function itemTotals(array $totals): array
    {
        return ['subtotal' => self::number($totals['line_subtotal']), 'subtotal_tax' => self::number($totals['line_subtotal_tax']),
            'total' => self::number($totals['line_total']), 'total_tax' => self::number($totals['line_total_tax'])];
    }

    public static function cartItem(array $item): array
    {
        [$extensions, $kizlo] = self::extensions($item);
        return self::pick($item, ['key', 'type', 'name', 'short_description', 'description', 'quantity', 'quantity_limits', 'low_stock_remaining', 'catalog_visibility']) + [
            'product_id' => $kizlo['product_id'] ?? $item['id'], 'variation_id' => ($kizlo['variation_id'] ?? 0) ?: null,
            'sku' => $item['sku'] !== '' ? $item['sku'] : null, 'slug' => $kizlo['slug'] ?? '', 'url' => $kizlo['url'] ?? null,
            'allows_backorders' => $item['backorders_allowed'], 'shows_backorder_badge' => $item['show_backorder_badge'], 'is_sold_individually' => $item['sold_individually'],
            'images' => self::images($item['images']), 'selected_attributes' => self::selectedAttributes($item['variation']),
            'item_data' => array_map(static fn(array $entry): array => ['name' => $entry['name'], 'value' => $entry['value'], 'display' => $entry['display'] ?? null], $item['item_data']),
            'prices' => self::prices($item['prices']), 'totals' => self::itemTotals($item['totals']),
            'custom' => self::object($kizlo['custom'] ?? []), 'extensions' => self::object($extensions),
        ];
    }

    public static function checkout(array $data): array
    {
        [$extensions, $kizlo] = self::extensions($data);
        $payment = $data['payment_result'] ?? null;
        return self::pick($data, ['status', 'customer_note']) + [
            'order_id' => $data['order_id'] ?: null, 'order_number' => ($data['order_number'] === '' || $data['order_number'] === '0') ? null : $data['order_number'],
            'order_key' => $data['order_key'] ?: null, 'is_paid' => ($kizlo['is_paid'] ?? false) === true, 'customer_id' => $data['customer_id'] ?: null,
            'billing_address' => self::address($data['billing_address'], true), 'shipping_address' => self::address($data['shipping_address']),
            'payment_method' => $data['payment_method'] !== '' ? $data['payment_method'] : null,
            'payment_result' => empty($payment['payment_status']) ? null : [
                'status' => $payment['payment_status'], 'details' => $payment['payment_details'], 'redirect_url' => $payment['redirect_url'] ?: null,
            ],
            'additional_fields' => self::fields($data['additional_fields'] ?? []), 'extensions' => self::object($extensions),
        ];
    }

    public static function customer(array $data): array
    {
        return self::pick($data, ['id', 'email', 'first_name', 'last_name', 'role', 'username', 'is_paying_customer']) + [
            'avatar_url' => $data['avatar_url'] ?: null, 'billing' => self::address($data['billing'], true), 'shipping' => self::address($data['shipping']),
            'additional_fields' => self::fields($data['additional_fields'] ?? []), 'registered_at' => self::timestamp($data['date_created_gmt']) ?? 0,
            'meta' => Content::metadata(array_filter(array_column($data['meta_data'] ?? [], 'value', 'key'), static fn($key): bool => !str_starts_with((string) $key, '_'), ARRAY_FILTER_USE_KEY)),
        ];
    }

    public static function productSummary(array $data): array
    {
        [$extensions, $kizlo] = self::extensions($data);
        $termUrls = [];
        foreach ($kizlo['term_urls'] ?? [] as $term) $termUrls[$term['taxonomy'] . ':' . $term['id']] = $term['url'];
        $result = self::pick($data, ['id', 'name', 'slug', 'type', 'short_description', 'description', 'is_password_protected', 'price_html', 'review_count',
            'has_options', 'is_purchasable', 'is_in_stock', 'is_on_backorder', 'stock_availability', 'low_stock_remaining', 'add_to_cart']);
        $result += [
            'parent_id' => $data['parent'] ?: null, 'variation_description' => $data['variation'], 'url' => $kizlo['url'] ?? null, 'sku' => $data['sku'] !== '' ? $data['sku'] : null,
            'is_on_sale' => $data['on_sale'], 'prices' => self::prices($data['prices'], $data['on_sale']), 'currency_format' => self::currency($data['prices']),
            'average_rating' => self::number($data['average_rating']), 'images' => self::images($data['images']),
            'attributes' => array_map(static fn(array $attribute): array => self::pick($attribute, ['id', 'name', 'has_variations']) + [
                'taxonomy' => $attribute['taxonomy'] ?? null, 'terms' => array_map(static fn(array $term): array => self::pick($term, ['id', 'name', 'slug']) + ['is_default' => $term['default'] ?? false], $attribute['terms']),
            ], $data['attributes']),
            'variations' => array_map(static fn(array $variation): array => ['id' => $variation['id'], 'attributes' => array_map(static fn(array $attribute): array => ['name' => $attribute['name'], 'value' => $attribute['value'] ?? null], $variation['attributes'])], $data['variations']),
            'grouped_product_ids' => $data['grouped_products'], 'is_sold_individually' => $data['sold_individually'], 'extensions' => self::object($extensions),
        ];
        foreach (['categories' => 'product_cat', 'tags' => 'product_tag', 'brands' => 'product_brand'] as $key => $taxonomy) {
            $result[$key] = array_map(static fn(array $term): array => self::pick($term, ['id', 'name', 'slug']) + ['url' => $termUrls[$taxonomy . ':' . $term['id']] ?? null], $data[$key]);
        }
        $result['add_to_cart'] = self::pick($data['add_to_cart'], ['text', 'description', 'single_text', 'minimum', 'maximum', 'multiple_of']);
        return $result;
    }

    public static function product(array $data, ?array $recommendations = null): array
    {
        [, $kizlo] = self::extensions($data);
        $embedded = $data['_embedded'] ?? [];
        if ($recommendations === null && isset($data['_embedded'])) {
            $recommendations = [];
            foreach (['upsells' => 'upsells', 'cross_sells' => 'cross_sells', 'related' => 'related'] as $target => $source) {
                $recommendations[$target] = array_map(self::productSummary(...), array_merge([], ...($embedded[$source] ?? [])));
            }
        }
        return self::productSummary($data) + self::pick($data, ['weight', 'dimensions', 'formatted_weight', 'formatted_dimensions']) + [
            'stock_quantity' => (is_int($kizlo['stock'] ?? null) || is_float($kizlo['stock'] ?? null)) ? $kizlo['stock'] + 0 : null, 'hs_code' => ($kizlo['hs_code'] ?? '') !== '' ? $kizlo['hs_code'] : null,
            'sale_starts_at' => self::timestamp($kizlo['on_sale_from'] ?? null), 'sale_ends_at' => self::timestamp($kizlo['on_sale_to'] ?? null),
            'seo' => isset($kizlo['seo']) ? Content::seo($kizlo['seo']) : null, 'custom' => self::object($kizlo['custom'] ?? []), 'recommendations' => $recommendations,
        ];
    }

    public static function filters(array $data): ?array
    {
        if (empty($data['price_range'])) return null;
        $term = static fn(array $item): array => self::pick($item, ['id', 'name', 'count', 'description', 'slug', 'taxonomy']) + ['parent_id' => $item['parent']];
        return [
            'rating_counts' => array_values(array_filter($data['rating_counts'] ?? [], static fn(array $entry): bool => in_array($entry['rating'], [1, 2, 3, 4, 5], true))),
            'stock_statuses' => array_values(array_filter($data['stock_status_counts'] ?? [], static fn(array $entry): bool => in_array($entry['status'], ['instock', 'outofstock', 'onbackorder'], true))),
            'taxonomy_terms' => array_map(static fn(array $item): array => $term($item) + ['image' => $item['image']], $data['kizlo']['taxonomy_counts']),
            'attribute_terms' => array_map(static fn(array $item): array => $term($item) + ['swatch' => $item['swatch'], 'type' => $item['swatch_type']], $data['kizlo']['attribute_counts']),
            'price_range' => ['max_price' => self::number($data['price_range']['max_price']), 'min_price' => self::number($data['price_range']['min_price'])],
            'currency_format' => self::currency($data['price_range']),
        ];
    }

    public static function order(array $data): array
    {
        [, $kizlo] = self::extensions($data);
        return self::pick($data, ['id', 'status', 'needs_payment', 'needs_shipping', 'payment_requirements', 'errors']) + [
            'additional_fields' => self::fields($data['additional_fields'] ?? []), 'number' => $kizlo['number'] ?? (string) $data['id'],
            'created_at' => self::timestamp($kizlo['date_created_gmt'] ?? null) ?? 0, 'is_paid' => ($kizlo['is_paid'] ?? false) === true,
            'items' => array_map(self::orderItem(...), $data['items']), 'coupons' => self::coupons($data['coupons']), 'fees' => self::fees($data['fees']),
            'billing_address' => self::address($data['billing_address'], true), 'shipping_address' => self::address($data['shipping_address']),
            'totals' => self::totals($data['totals']) + ['subtotal' => self::number($data['totals']['subtotal']), 'refund_total' => self::number($data['totals']['total_refund'])],
            'currency_format' => self::currency($data['totals']),
        ];
    }

    private static function orderItem(array $item): array
    {
        [$extensions, $kizlo] = self::extensions($item);
        $product = null;
        if (($kizlo['product_exists'] ?? false) === true) $product = [
            'sku' => $item['sku'] !== '' ? $item['sku'] : null, 'slug' => $kizlo['slug'] ?? '', 'url' => $kizlo['url'] ?? null,
            'short_description' => $item['short_description'], 'description' => $item['description'], 'images' => self::images($item['images']),
            'prices' => self::prices($item['prices']), 'custom' => self::object($kizlo['custom'] ?? []),
        ];
        return self::pick($item, ['id', 'name', 'quantity', 'item_data']) + [
            'product_id' => ($kizlo['product_id'] ?? 0) ?: null, 'variation_id' => ($kizlo['variation_id'] ?? 0) ?: null,
            'hs_code' => ($kizlo['hs_code'] ?? '') !== '' ? $kizlo['hs_code'] : null, 'selected_attributes' => self::selectedAttributes($item['variation']),
            'totals' => self::itemTotals($item['totals']), 'product' => $product, 'extensions' => self::object($extensions),
        ];
    }

    public static function storefront(array $data): array
    {
        $data['address']['countries'] = array_map(static function (array $country): array {
            $country['allow_billing'] = $country['allowBilling']; $country['allow_shipping'] = $country['allowShipping'];
            unset($country['allowBilling'], $country['allowShipping']);
            $country['locale'] = array_map(static fn(array $override): array => array_filter(self::pick($override, ['label', 'required', 'hidden', 'index']), static fn($value, $key): bool => match ($key) {
                'label' => is_string($value), 'required', 'hidden' => is_bool($value), 'index' => is_int($value) || is_float($value), default => false,
            }, ARRAY_FILTER_USE_BOTH), $country['locale']);
            return $country;
        }, $data['address']['countries']);
        $data['address']['fields'] = array_map(static function (array $field): array {
            $id = $field['id']; $location = $field['location'];
            $core = ['first_name', 'last_name', 'company', 'address_1', 'address_2', 'city', 'state', 'postcode', 'country', 'phone'];
            $projected = $id === 'kizlo/tax-id';
            $path = in_array($id, $core, true) ? [$id] : ($projected ? ['tax_id'] : ['additional_fields', $id]);
            $field['bindings'] = $location !== 'address'
                ? ['other' => $id === 'email' ? ['billing_address', 'email'] : ['additional_fields', $id]]
                : ['billing' => $path] + ($projected ? [] : ['shipping' => $path]);
            $field['optional_label'] = $field['optionalLabel']; unset($field['optionalLabel']);
            $field['attributes'] = self::object($field['attributes'] ?? []);
            $field['options'] = $field['options'] ?? [];
            foreach (['required', 'hidden'] as $rule) {
                $value = $field[$rule];
                $field[$rule] = is_bool($value) ? $value : (is_object($value) || (is_array($value) && !array_is_list($value)) ? (object) $value : false);
            }
            $field += ['attributes' => (object) [], 'type' => null, 'autocomplete' => null, 'index' => null, 'placeholder' => null, 'options' => []];
            return $field;
        }, $data['address']['fields']);
        $methods = $data['checkout']['local_pickup']['method_ids'] ?? null;
        $data['checkout']['local_pickup']['method_ids'] = is_array($methods) && count(array_filter($methods, 'is_string')) === count($methods) ? array_values($methods) : null;
        return $data;
    }
}
