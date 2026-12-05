<?php

namespace Kizlo\Tests\Introspection;

use Kizlo\Modules\Introspection\Document;
use Kizlo\Modules\Introspection\OperationErrors;

/**
 * The emitted document: what it contains, how it is ordered, and that identical
 * configuration hashes identically.
 */
class DocumentTest extends IntrospectionTestCase
{
    public function test_a_plugin_with_nothing_registered_still_produces_a_valid_document(): void
    {
        $document = $this->document();

        $this->assertSame('1.2', $document['version']);
        $this->assertStringStartsWith('sha256:', $document['hash']);
        $this->assertSame(['version', 'hash', 'schemas', 'apis', 'events', 'diagnostics'], array_keys($document));
    }

    public function test_the_core_schemas_ship_with_the_document(): void
    {
        $schemas = $this->document()['schemas'];

        foreach ([
            'kizlo.error',
            'kizlo.media',
            'kizlo.media-image',
            'kizlo.media-image-variant',
            'kizlo.media-video',
            'kizlo.media-audio',
            'kizlo.media-file',
            'kizlo.seo',
        ] as $id) {
            $this->assertArrayHasKey($id, $schemas);
        }
    }

    public function test_media_is_a_union_of_named_discriminated_members(): void
    {
        $schemas = $this->document()['schemas'];

        $this->assertSame([
            ['$ref' => 'kizlo.media-image'],
            ['$ref' => 'kizlo.media-video'],
            ['$ref' => 'kizlo.media-audio'],
            ['$ref' => 'kizlo.media-file'],
        ], $schemas['kizlo.media']['oneOf']);

        foreach (['image', 'video', 'audio', 'file'] as $type) {
            $this->assertSame(
                [$type],
                $schemas["kizlo.media-{$type}"]['properties']['type']['enum'],
            );
        }
    }

    public function test_only_image_media_publishes_image_properties(): void
    {
        $schemas = $this->document()['schemas'];

        foreach (['kizlo.media-video', 'kizlo.media-audio', 'kizlo.media-file'] as $id) {
            foreach (['alt', 'variants', 'srcset'] as $property) {
                $this->assertArrayNotHasKey($property, $schemas[$id]['properties'], "{$id}.{$property}");
            }
        }

        $this->assertArrayHasKey('duration', $schemas['kizlo.media-video']['properties']);
        $this->assertArrayHasKey('duration', $schemas['kizlo.media-audio']['properties']);
        $this->assertArrayNotHasKey('duration', $schemas['kizlo.media-image']['properties']);
        $this->assertArrayNotHasKey('duration', $schemas['kizlo.media-file']['properties']);
    }

    public function test_settings_image_properties_reference_the_image_member(): void
    {
        $schemas = $this->document()['schemas'];

        $this->assertSame('kizlo.media-image', $schemas['kizlo.settings-site']['properties']['fallback_image']['$ref']);
        $this->assertSame('kizlo.media-image', $schemas['kizlo.settings-person']['properties']['image']['$ref']);
        $this->assertSame('kizlo.media-image', $schemas['kizlo.settings-organization']['properties']['logo']['$ref']);

        foreach (['logo', 'logo_dark', 'logo_icon', 'logo_icon_dark', 'logo_wordmark', 'logo_wordmark_dark', 'favicon', 'app_icon'] as $key) {
            $this->assertSame('kizlo.media-image', $schemas['kizlo.settings-brand']['properties'][$key]['$ref'], $key);
        }
    }

    public function test_schema_ids_api_ids_paths_operations_errors_and_responses_are_sorted(): void
    {
        $this->registerRouteSchema('zeta.thing', ['type' => 'object', 'properties' => []]);
        $this->registerRouteSchema('alpha.thing', ['type' => 'object', 'properties' => []]);

        $this->registerRouteSpec($this->operation(['id' => 'zeta.api', 'route' => '/zeta']));
        $this->registerRouteSpec($this->operation([
            'id'        => 'alpha.api',
            'route'     => '/beta',
            'operation' => 'retrieve',
            'method'    => 'POST',
            'errors'    => ['zeta_error', 'alpha_error'],
            'responses' => ['500' => ['body' => ['$ref' => 'kizlo.error']], '200' => ['body' => ['type' => 'string']]],
        ]));
        $this->registerRouteSpec($this->operation(['id' => 'alpha.api', 'route' => '/alpha']));

        $document = $this->document();

        $ids = array_keys($document['schemas']);
        $this->assertSame($ids, $this->sorted($ids));

        $apis = array_keys($document['apis']);
        $this->assertSame($apis, $this->sorted($apis));
        $this->assertSame(['/alpha', '/beta'], array_keys($document['apis']['alpha.api']['paths']));

        $operation = $document['apis']['alpha.api']['paths']['/beta']['retrieve'];
        $this->assertSame('POST', $operation['method']);
        // A described route the guard leaves alone inherits only WordPress's own
        // pre-dispatch codes; they sort in with the declared ones.
        $this->assertSame(['alpha_error', ...OperationErrors::NATIVE, 'zeta_error'], $operation['errors']);
        // PHP coerces numeric array keys to integers; JSON encoding turns them back
        // into the string object keys the contract specifies. 400, 401 and 403 are
        // the envelopes that ride along with the inherited pre-dispatch errors.
        $this->assertSame(['200', '400', '401', '403', '500'], array_map('strval', array_keys($operation['responses'])));
    }

    public function test_object_properties_keep_their_declared_order(): void
    {
        $this->registerRouteSchema('acme.widget', [
            'type'       => 'object',
            'properties' => [
                'zeta'  => ['type' => 'string'],
                'alpha' => ['type' => 'string'],
                'mid'   => ['type' => 'string'],
            ],
        ]);

        $this->assertSame(
            ['zeta', 'alpha', 'mid'],
            array_keys($this->document()['schemas']['acme.widget']['properties']),
        );
    }

    public function test_identical_configuration_produces_an_identical_hash(): void
    {
        $this->registerRouteSchema('acme.widget', ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]]);
        $this->registerRouteSpec($this->operation());

        $first = $this->document();

        $this->assertSame($first['hash'], $this->document()['hash']);
    }

    public function test_a_changed_contract_changes_the_hash(): void
    {
        $this->registerRouteSchema('acme.widget', ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]]);
        $before = $this->document()['hash'];

        $this->registerRouteSchema('acme.other', ['type' => 'object', 'properties' => []]);

        $this->assertNotSame($before, $this->document()['hash']);
    }

    public function test_changing_the_format_version_changes_the_hash(): void
    {
        $document = $this->document();
        $changed  = ['version' => '2.0'] + $document;

        $this->assertNotSame($document['hash'], Document::hash($changed));
    }

    public function test_the_hash_covers_the_document_without_itself(): void
    {
        $document = $this->document();

        $hashable = $document;
        unset($hashable['hash']);

        $this->assertSame(
            'sha256:' . hash('sha256', (string) wp_json_encode($hashable, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION)),
            $document['hash'],
        );
    }

    public function test_an_operation_is_emitted_without_the_registrys_bookkeeping(): void
    {
        $this->registerRouteSpec($this->operation([
            'summary'     => 'List widgets',
            'description' => 'Every widget.',
            'deprecated'  => true,
        ]));

        $operation = $this->document()['apis']['acme.widgets']['paths']['/widgets']['list'];

        $this->assertSame(
            ['method', 'summary', 'description', 'deprecated', 'errors', 'input', 'responses'],
            array_keys($operation),
        );
        $this->assertSame('acme/v1', $this->document()['apis']['acme.widgets']['namespace']);
    }

    public function test_optional_operation_metadata_is_omitted_when_not_declared(): void
    {
        $this->registerRouteSpec($this->operation());

        $operation = $this->document()['apis']['acme.widgets']['paths']['/widgets']['list'];

        // `summary`, `description` and `deprecated` stay out; `errors` is never empty,
        // because what sits in front of the route applies whether or not it says so.
        $this->assertSame(['method', 'errors', 'input', 'responses'], array_keys($operation));
        $this->assertSame(OperationErrors::NATIVE, $operation['errors']);
    }

    /**
     * @param array<int, string> $values
     * @return array<int, string>
     */
    private function sorted(array $values): array
    {
        sort($values, SORT_STRING);

        return $values;
    }
}
