<?php

namespace Kizlo\WooCommerce\Modules\Contract;

use Automattic\WooCommerce\StoreApi\RoutesController;
use Automattic\WooCommerce\StoreApi\Routes\V1;
use Automattic\WooCommerce\StoreApi\StoreApi;
use Kizlo\Modules\Introspection\OperationErrors;
use Kizlo\WooCommerce\Modules\Product\ProductController;
use Kizlo\WooCommerce\Modules\Product\ProductModule;
use WP_REST_Request;

/** Register final storefront endpoints with WooCommerce's in-process handlers and validators. */
final class StorefrontApi
{
    /** @var array<string, array<string, true>> */
    private array $operations = [];

    public function register(): void
    {
        add_action('init', [$this, 'routes'], 30);
    }

    public function routes(): void
    {
        add_filter('kizlo_introspection_routes', [$this, 'describe'], 20);
        /** @var RoutesController $controller */
        $controller = StoreApi::container()->get(RoutesController::class);
        $routes = [
            V1\Cart::IDENTIFIER,
            V1\CartAddItem::IDENTIFIER,
            V1\CartUpdateItem::IDENTIFIER,
            V1\CartRemoveItem::IDENTIFIER,
            V1\CartApplyCoupon::IDENTIFIER,
            V1\CartRemoveCoupon::IDENTIFIER,
            V1\CartSelectShippingRate::IDENTIFIER,
            V1\CartUpdateCustomer::IDENTIFIER,
            V1\Checkout::IDENTIFIER,
            V1\CheckoutOrder::IDENTIFIER,
            V1\Order::IDENTIFIER,
            V1\Products::IDENTIFIER,
            V1\ProductsById::IDENTIFIER,
            V1\ProductsBySlug::IDENTIFIER,
            V1\ProductCollectionData::IDENTIFIER,
        ];
        $endpoints = [];
        foreach ($routes as $identifier) {
            $handler = clone $controller->get($identifier);
            $handler->set_namespace(KIZLO_API_NAMESPACE . '/woocommerce');
            $endpoints['/' . WooCommerceNamespaces::STORE . $handler->get_path()] = $handler->get_args();
        }
        $endpoints = RouteCorrections::completeCartItems(RouteCorrections::completeArguments($endpoints));
        foreach ($endpoints as $path => $handlers) {
            $route = substr($path, strlen('/' . WooCommerceNamespaces::STORE));
            $session = !str_starts_with($route, '/products');
            foreach ($handlers as $handler) {
                if (!is_array($handler) || !is_callable($handler['callback'] ?? null)) continue;
                if (str_starts_with($route, '/products/(?P<')) {
                    $read = $handler['callback'];
                    $products = new ProductController(new ProductModule());
                    $handler['callback'] = static fn(WP_REST_Request $request) => $products->readStoreProduct($request, $read);
                    $handler['args']['preview_token'] = ['type' => 'string', 'maxLength' => 4096];
                }
                $handler['args'] = \Kizlo\WooCommerce\Modules\Presentation\Requests::arguments($handler['args'] ?? [], $route);
                $callback = $handler['callback'];
                $handler['callback'] = static function (WP_REST_Request $request) use ($callback) {
                    \Kizlo\WooCommerce\Modules\Presentation\Requests::normalize($request);
                    return \Kizlo\Modules\Presentation\Content::withFullFields($request, static fn() => $callback($request));
                };
                foreach (explode(',', (string) $handler['methods']) as $method) {
                    $method = strtoupper(trim($method));
                    if (!$session && $method !== 'GET') continue;
                    $this->operations[$route][$method] = true;
                    unset($handler['methods']);
                    kizlo_register_route($handler + [
                        'route' => '/woocommerce' . $route,
                        'method' => $method,
                        'access' => $session ? 'custom' : 'public',
                    ]);
                }
            }
        }
    }

    /**
     * Reuse the handlers' corrected wire schemas, including extensions, without a second catalogue.
     *
     * @param array<int, array<string, mixed>> $routes
     * @return array<int, array<string, mixed>>
     */
    public function describe(array $routes): array
    {
        foreach ($routes as $declaration) {
            if (($declaration['namespace'] ?? '') !== WooCommerceNamespaces::STORE) continue;
            $route = $declaration['route'];
            if (!isset($this->operations[$route][$declaration['method']])) continue;
            $declaration['id'] = str_replace('woocommerce.store.', 'woocommerce.kizlo.', $declaration['id']);
            $declaration['id'] = strtolower((string) preg_replace('/([a-z0-9])([A-Z])/', '$1_$2', $declaration['id']));
            $declaration['namespace'] = KIZLO_API_NAMESPACE;
            $declaration['route'] = '/woocommerce' . $route;
            $declaration['access'] = str_starts_with($route, '/products') ? 'public' : 'custom';
            if (str_starts_with($route, '/products/(?P<')) {
                $declaration['input']['properties']['preview_token'] = ['type' => 'string', 'maxLength' => 4096];
                $declaration['errors'][] = 'woocommerce_rest_product_invalid_id';
                $declaration['errors'][] = 'woocommerce_rest_product_invalid_slug';
                $declaration['responses']['404'] = ['body' => ['$ref' => 'kizlo.error']];
            }
            $parts = &$declaration['input'];
            // These discovery declarations still use the flat request vocabulary here.
            $properties = $parts['properties'] ?? [];
            $wire = \Kizlo\WooCommerce\Modules\Presentation\Requests::arguments(['billing_address' => $properties['billing_address'] ?? [], 'shipping_address' => $properties['shipping_address'] ?? [], 'payment_method' => $properties['payment_method'] ?? []], $route);
            foreach (['billing_address', 'shipping_address', 'payment_method'] as $name) if (isset($properties[$name])) $parts['properties'][$name] = $wire[$name];
            if (str_starts_with($route, '/checkout') && in_array($declaration['method'], ['POST', 'PUT', 'PATCH'], true)) {
                foreach (['success_path', 'cancel_path'] as $name) $parts['properties'][$name] = $wire[$name];
            }
            foreach (['billing_address', 'shipping_address'] as $name) {
                if (isset($parts['properties'][$name]['properties']['additional_fields'])) $parts['properties'][$name]['properties']['additional_fields']['additionalProperties'] = ['anyOf' => [['type' => 'string'], ['type' => 'boolean']]];
            }
            if (str_starts_with($route, '/products/(?P<')) $parts['properties']['recommendations'] = ['type' => 'boolean'];
            unset($parts);
            $declaration['errors'] = array_values(array_diff($declaration['errors'] ?? [], OperationErrors::SHARED));
            $routes[] = OperationErrors::withShared($declaration);
        }
        return $routes;
    }
}
