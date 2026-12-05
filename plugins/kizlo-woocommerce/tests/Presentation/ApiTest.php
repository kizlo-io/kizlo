<?php

namespace Kizlo\WooCommerce\Tests\Presentation;

use Kizlo\WooCommerce\Tests\TestCase;
use WC_Product_Simple;
use WP_REST_Request;

final class ApiTest extends TestCase
{
    public function test_internal_rest_dispatch_returns_the_final_product_page(): void
    {
        $this->bootRestServer();
        // Plugin boot hooks are reset by the WordPress test harness.
        (new \Kizlo\WooCommerce\Modules\Presentation\PresentationModule())->register();
        $currency = get_option('woocommerce_currency');
        update_option('woocommerce_currency', 'USD');
        $product = new WC_Product_Simple();
        $product->set_name('Final API product');
        $product->set_regular_price('12.50');
        $product->set_status('publish');
        $id = $product->save();
        try {
            $request = new WP_REST_Request('GET', '/kizlo/v1/woocommerce/products');
            $request->set_query_params(['include' => [$id], 'per_page' => 1]);
            $response = rest_do_request($request);
            $this->assertSame(200, $response->get_status(), wp_json_encode($response->get_data()));
            $data = $response->get_data();
            $this->assertSame(1, $data['meta']['total_items']);
            $this->assertSame($id, $data['items'][0]['id']);
            $this->assertSame(1250, $data['items'][0]['prices']['price']);
            $this->assertSame('USD', $data['items'][0]['currency_format']['currency_code']);
            $this->assertArrayNotHasKey('on_sale', $data['items'][0]);
        } finally {
            $product->delete(true);
            update_option('woocommerce_currency', $currency);
        }
    }
}
