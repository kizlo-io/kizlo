<?php

namespace Kizlo\Tests\Presentation;

use Kizlo\Modules\Presentation\Content;
use WP_UnitTestCase;

final class ContentTest extends WP_UnitTestCase
{
    public function test_wordpress_owns_the_previous_sdk_response_transformations(): void
    {
        $fixtures = json_decode(file_get_contents(__DIR__ . '/fixtures.json'), true, 512, JSON_THROW_ON_ERROR);
        foreach ($fixtures as $fixture) {
            $method = $fixture['model'];
            $this->assertEquals($fixture['expected'], json_decode(wp_json_encode(Content::$method($fixture['input'])), true), $method);
        }
    }
}
