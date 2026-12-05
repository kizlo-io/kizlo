<?php

namespace Kizlo\WooCommerce\Tests\Presentation;

use InvalidArgumentException;
use Kizlo\WooCommerce\Modules\Presentation\Requests;
use WP_REST_Request;
use WP_UnitTestCase;

final class RequestsTest extends WP_UnitTestCase
{
    public function test_final_snake_case_inputs_are_normalized_in_wordpress(): void
    {
        $request = new WP_REST_Request('POST', '/kizlo/v1/woocommerce/checkout');
        $request->set_body_params(['billing_address' => ['tax_id' => '', 'additional_fields' => ['qa/reference' => 'A', 'qa/flag' => false]],
            'success_path' => '/thanks', 'extensions' => ['kizlo' => ['other' => true]]]);
        Requests::normalize($request);
        $this->assertSame(['qa/reference' => 'A', 'qa/flag' => false, 'kizlo/tax-id' => ''], $request->get_param('billing_address'));
        $this->assertSame(['other' => true, 'success_path' => '/thanks'], $request->get_param('extensions')['kizlo']);
    }

    public function test_omission_does_not_clear_the_tax_id(): void
    {
        $request = new WP_REST_Request('POST', '/kizlo/v1/woocommerce/cart/update-customer');
        $request->set_param('billing_address', ['first_name' => 'Ada']);
        Requests::normalize($request);
        $this->assertSame(['first_name' => 'Ada'], $request->get_param('billing_address'));
    }

    public function test_conflicting_tax_id_sources_are_rejected(): void
    {
        $request = new WP_REST_Request('POST', '/kizlo/v1/woocommerce/checkout');
        $request->set_param('billing_address', ['tax_id' => 'A', 'kizlo/tax-id' => 'B']);
        $this->expectException(InvalidArgumentException::class);
        Requests::normalize($request);
    }

    public function test_off_site_redirects_are_rejected(): void
    {
        $request = new WP_REST_Request('POST', '/kizlo/v1/woocommerce/checkout');
        $request->set_param('success_path', '//evil.example');
        $this->expectException(InvalidArgumentException::class);
        Requests::normalize($request);
    }
}
