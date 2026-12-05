<?php

namespace Kizlo\WooCommerce\Tests\Presentation;

use Kizlo\WooCommerce\Modules\Presentation\Commerce;
use WP_UnitTestCase;

final class CommerceTest extends WP_UnitTestCase
{
    public function test_final_responses_preserve_the_previous_formatters_without_sdk_mapping(): void
    {
        $fixtures = json_decode(file_get_contents(__DIR__ . '/fixtures.json'), true, 512, JSON_THROW_ON_ERROR);
        foreach ($fixtures as $fixture) {
            $method = $fixture['model'];
            $actual = Commerce::$method($fixture['input']);
            $this->assertEquals($fixture['expected'], json_decode(wp_json_encode($actual), true), $method);
        }
    }

    public function test_native_object_records_keep_opaque_json_objects(): void
    {
        $fixtures = json_decode(file_get_contents(__DIR__ . '/fixtures.json'), false, 512, JSON_THROW_ON_ERROR);
        foreach ($fixtures as $fixture) {
            $method = $fixture->model;
            $result = Commerce::$method(Commerce::native($fixture->input));
            $this->assertEquals($fixture->expected, json_decode(wp_json_encode($result)), $method);
        }
        $extension = (object) ['empty' => (object) [], 'camelKey' => true];
        $source = (object) ['extensions' => (object) ['plugin' => $extension], 'custom' => (object) ['empty' => (object) []]];
        $result = Commerce::native($source);
        $this->assertSame($extension, $result['extensions']['plugin']);
        $this->assertSame($source->custom, $result['custom']);
    }

    public function test_extensions_and_custom_fields_keep_their_authored_keys(): void
    {
        $fixtures = json_decode(file_get_contents(__DIR__ . '/fixtures.json'), true, 512, JSON_THROW_ON_ERROR);
        $cart = $fixtures[0]['input'];
        $cart['extensions']['thirdParty'] = ['camelKey' => true];
        $cart['items'][0]['extensions']['kizlo']['custom'] = ['camelField' => 'kept'];
        $result = Commerce::cart($cart);
        $this->assertSame(['camelKey' => true], (array) $result['extensions']->thirdParty);
        $this->assertSame('kept', $result['items'][0]['custom']->camelField);
    }
    public function test_customer_metadata_does_not_expose_private_keys_or_change_public_values(): void
    {
        $fixtures = json_decode(file_get_contents(__DIR__ . '/fixtures.json'), true, 512, JSON_THROW_ON_ERROR);
        $customer = $fixtures[3]['input'];
        $customer['meta_data'] = [['key' => '_private', 'value' => 'secret'], ['key' => 'public', 'value' => ['id' => 42]], ['key' => 'zero', 'value' => '0']];
        $result = Commerce::customer($customer);
        $this->assertSame(['public' => '{"id":42}', 'zero' => '0'], (array) $result['meta']);
    }
}
