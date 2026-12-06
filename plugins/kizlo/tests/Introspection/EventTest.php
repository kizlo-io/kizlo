<?php

namespace Kizlo\Tests\Introspection;

use Kizlo\Modules\Introspection\Registry;

final class EventTest extends IntrospectionTestCase
{
    private mixed $saved = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->saved = isset($GLOBALS['wp_filter']['kizlo_introspection_events']) ? clone $GLOBALS['wp_filter']['kizlo_introspection_events'] : null;
    }

    protected function tearDown(): void
    {
        if ($this->saved === null) unset($GLOBALS['wp_filter']['kizlo_introspection_events']);
        else $GLOBALS['wp_filter']['kizlo_introspection_events'] = $this->saved;
        parent::tearDown();
    }

    public function test_registered_events_share_schemas_and_change_the_contract_hash(): void
    {
        $before = Registry::build();
        kizlo_register_route_schema('shop.inventory', static fn(): array => ['type' => 'object', 'properties' => ['product_id' => ['type' => 'integer', 'required' => true]]]);
        kizlo_register_event(['type' => 'inventory.changed', 'data' => ['$ref' => 'shop.inventory']]);
        $after = Registry::build();
        $this->assertSame(['$ref' => 'shop.inventory'], $after['events']['inventory.changed']['data']);
        $this->assertNotSame($before['hash'], $after['hash']);
        $this->assertSame($after['hash'], Registry::build()['hash']);
        $this->assertSame('null', $after['events']['settings.site.updated']['data']['type']);
        $this->assertArrayHasKey('post.updated', $after['events']);
    }

    public function test_conflicting_and_unresolvable_events_are_reported_and_excluded(): void
    {
        kizlo_register_event(['type' => 'inventory.changed', 'data' => ['type' => 'object']]);
        kizlo_register_event(['type' => 'inventory.changed', 'data' => ['type' => 'string']]);
        kizlo_register_event(['type' => 'inventory.missing', 'data' => ['$ref' => 'missing.schema']]);
        $document = Registry::build();
        $this->assertArrayNotHasKey('inventory.changed', $document['events']);
        $this->assertArrayNotHasKey('inventory.missing', $document['events']);
        $errors = array_filter($document['diagnostics'], static fn(array $item): bool => $item['type'] === 'error' && array_key_exists('event_type', (array) $item['data']));
        $this->assertCount(2, $errors);
    }
}
