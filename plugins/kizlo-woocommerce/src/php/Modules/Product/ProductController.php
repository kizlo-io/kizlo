<?php

namespace Kizlo\WooCommerce\Modules\Product;

use Automattic\WooCommerce\StoreApi\SchemaController;
use Automattic\WooCommerce\StoreApi\Schemas\V1\ProductSchema;
use Automattic\WooCommerce\StoreApi\StoreApi;
use Kizlo\Modules\Preview\PreviewToken;
use WP_Error;
use WP_Comment;
use WC_Product;
use WP_REST_Request;
use WP_REST_Response;
use Kizlo\WooCommerce\Modules\Product\ProductModule;

class ProductController
{
    public function __construct(private ProductModule $product) {}

    public function register(): void
    {
        foreach (['/wc/store/v1/products', '/kizlo/v1/woocommerce/products'] as $products) {
            kizlo_register_route_interceptor([
                'route' => $products . '/collection-data',
                'method' => 'GET',
                'callback' => function (WP_REST_Request $request, WP_REST_Response | WP_Error $response) {
                    $response->set_data($this->product->extendCollection($response->get_data()));
                    return $response;
                }
            ]);

            kizlo_register_route_interceptor([
                'route'  => $products . '/:identifier',
                'method' => 'GET',
                'callback' => [$this, 'prepareStoreProductCallback'],
            ]);
        }

        add_filter('woocommerce_rest_prepare_product_cat', [$this, 'prepareCategoryCallback'], PHP_INT_MAX, 2);
        add_filter('woocommerce_rest_prepare_product_review', [$this, 'prepareReviewCallback'], PHP_INT_MAX, 2);
        add_filter('woocommerce_rest_prepare_product_object', [$this, 'prepareProductCallback'], PHP_INT_MAX, 3);
    }

    /** Product preview authorization belongs to the final WordPress endpoint. */
    public function readStoreProduct(WP_REST_Request $request, callable $read): WP_REST_Response|WP_Error
    {
        $token = (string) $request->get_param('preview_token');
        if ($token === '') return $read($request);

        $post = $request->get_param('id') !== null
            ? get_post((int) $request->get_param('id'))
            : get_page_by_path((string) $request->get_param('slug'), OBJECT, 'product');
        $preview = $post instanceof \WP_Post && $post->post_type === 'product' ? PreviewToken::resolve($token, $post) : null;
        $product = $preview === null ? false : wc_get_product($preview->ID);
        if (!$product instanceof WC_Product) {
            return new WP_Error('woocommerce_rest_product_invalid_id', 'Product not found.', ['status' => 404]);
        }

        /** @var ProductSchema $schema */
        $schema = StoreApi::container()->get(SchemaController::class)->get(ProductSchema::IDENTIFIER);
        return new WP_REST_Response($this->product->extendStoreProductDetail($schema->get_item_response($product), $product), 200, [
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function prepareProductCallback(WP_REST_Response | WP_Error $response, WC_Product $product, WP_REST_Request $request): WP_REST_Response | WP_Error
    {
        if (is_wp_error($response)) return $response;

        $response->set_data($this->product->extendProduct($response->get_data(), $product));

        return $response;
    }

    public function prepareStoreProductCallback(WP_REST_Request $request, WP_REST_Response $response): WP_REST_Response
    {
        if ($request->get_param('context') === 'embed') return $response;

        $data = $response->get_data();
        if (! is_array($data) || ! isset($data['id'])) return $response;

        $product = wc_get_product((int) $data['id']);
        if (! $product instanceof WC_Product) return $response;

        $response->set_data($this->product->extendStoreProductDetail($data, $product));

        return $response;
    }

    public function prepareReviewCallback(WP_REST_Response | WP_Error $response, WP_Comment $comment): WP_REST_Response | WP_Error
    {
        if (is_wp_error($response)) return $response;

        $response->set_data($this->product->extendReview($response->get_data(), $comment));

        return $response;
    }

    public function prepareCategoryCallback(WP_REST_Response | WP_Error $response, $category): WP_REST_Response | WP_Error
    {
        if (is_wp_error($response)) return $response;

        $response->set_data($this->product->extendCategory($response->get_data(), $category));

        return $response;
    }
}
