<?php

namespace Kizlo\WooCommerce\Modules\Presentation;

use WP_REST_Request;
use WP_REST_Response;

final class PresentationModule
{
    public function register(): void
    {
        Schemas::register();
        add_filter('rest_request_after_callbacks', [$this, 'present'], PHP_INT_MAX, 3);
        add_filter('kizlo_introspection_routes', [$this, 'describe'], 30);
    }

    private static function model(string $route): ?string
    {
        if (preg_match('#^/kizlo/v1/woocommerce/(cart)(?:/|$)#', $route)) return 'cart';
        if (preg_match('#^/kizlo/v1/woocommerce/checkout(?:/|$)#', $route)) return 'checkout';
        if (preg_match('#^/kizlo/v1/woocommerce/orders?(?:/|$)#', $route)) return 'order';
        if (preg_match('#^/kizlo/v1/woocommerce/customers?(?:/|$)#', $route)) return 'customer';
        if ($route === '/kizlo/v1/woocommerce/storefront') return 'storefront';
        if (str_starts_with($route, '/kizlo/v1/woocommerce/products/collection-data')) return 'filters';
        if (preg_match('#^/kizlo/v1/woocommerce/products(?:/|$)#', $route)) return 'product';
        return null;
    }

    public function present(mixed $response, mixed $server, WP_REST_Request $request): mixed
    {
        $model = self::model($request->get_route());
        if ($model === null) return $response;
        if ($response instanceof \WP_Error) {
            foreach ($response->get_error_codes() as $code) {
                $data = $response->get_error_data($code);
                if (is_array($data) && isset($data['cart']['items_count'])) {
                    $data['cart'] = Commerce::cart(Commerce::native($data['cart']));
                    $response->add_data($data, $code);
                }
            }
            return $response;
        }
        if (!$response instanceof WP_REST_Response) return $response;
        if ($response->get_status() >= 400) {
            $response->set_data(self::errorEvidence($response->get_data()));
            return $response;
        }
        if ($response->get_status() < 200 || $response->get_status() >= 300) return $response;
        $data = Commerce::native($response->get_data());
        if (!is_array($data)) return $response;
        $result = array_is_list($data) ? array_map([Commerce::class, $model], $data)
            : ($model === 'product' ? Commerce::product($data, $request->get_param('recommendations') && !$request->get_param('preview_token') ? self::recommendations((int) $data['id']) : null) : Commerce::$model($data));
        if (array_is_list($data) && in_array($model, ['product', 'order'], true)) $result = \Kizlo\Modules\Presentation\Content::collection($result, $response, $request);
        $response->set_data($result);
        foreach (array_keys($response->get_links()) as $relation) $response->remove_link($relation);
        return $response;
    }

    private static function errorEvidence(mixed $error): mixed
    {
        if (!is_array($error)) return $error;
        if (isset($error['data']['cart']['items_count'])) $error['data']['cart'] = Commerce::cart(Commerce::native($error['data']['cart']));
        if (isset($error['additional_errors']) && is_array($error['additional_errors'])) $error['additional_errors'] = array_map(self::errorEvidence(...), $error['additional_errors']);
        return $error;
    }

    private static function recommendations(int $id): ?array
    {
        $product = wc_get_product($id);
        if (!$product) return null;
        $groups = ['upsells' => $product->get_upsell_ids(), 'cross_sells' => $product->get_cross_sell_ids(), 'related' => wc_get_related_products($id)];
        $result = [];
        foreach ($groups as $name => $ids) {
            if (!$ids) { $result[$name] = []; continue; }
            $request = new WP_REST_Request('GET', '/wc/store/v1/products');
            $request->set_query_params(['include' => array_slice($ids, 0, 100), 'per_page' => min(count($ids), 100), 'orderby' => 'include']);
            $response = rest_do_request($request);
            $result[$name] = $response->get_status() === 200 ? array_map(Commerce::productSummary(...), Commerce::native($response->get_data())) : [];
        }
        return $result;
    }

    public function describe(array $routes): array
    {
        foreach ($routes as &$route) {
            $model = self::model('/' . ($route['namespace'] ?? '') . ($route['route'] ?? ''));
            if ($model === null) continue;
            foreach ($route['responses'] ?? [] as $status => $response) {
                if ((int) $status < 200 || (int) $status >= 300) continue;
                $body = ['$ref' => 'woocommerce.final.' . ($model === 'filters' ? 'product_filters' : $model)];
                if ($model === 'filters') $body['nullable'] = true;
                $route['responses'][$status]['body'] = ($response['body']['type'] ?? '') === 'array'
                    ? ['type' => 'object', 'properties' => ['items' => ['type' => 'array', 'items' => $body, 'required' => true], 'meta' => ['$ref' => 'kizlo.final.list_metadata', 'required' => true]]]
                    : $body;
            }
        }
        return $routes;
    }
}
