<?php

namespace Kizlo\Modules\Webhook;

use Kizlo\Modules\Introspection\Diagnostics;
use Kizlo\Modules\Introspection\SchemaNormalizer;
use Kizlo\Modules\Introspection\SchemaResolver;
use Kizlo\Modules\Introspection\SchemaValidator;

/** Outgoing event contracts live beside the WordPress code that produces them. */
final class EventRegistry
{
    /** @param array<string, array<string, mixed>> $schemas @return array<string, array{data: array<string, mixed>}> */
    public static function collect(array $schemas, Diagnostics $diagnostics): array
    {
        $events = [];
        $conflicts = [];
        $validator = new SchemaValidator(new SchemaResolver($schemas), $diagnostics);
        $contributions = apply_filters('kizlo_introspection_events', self::builtins());
        if (!is_array($contributions)) {
            $diagnostics->error(['keyword' => 'events'], 'Event contracts must be a list.');
            return [];
        }
        foreach ($contributions as $entry) {
            $type = is_array($entry) ? ($entry['type'] ?? '') : '';
            if (!is_string($type) || preg_match('/^[a-z][a-z0-9_]*(?:[.][a-z][a-z0-9_]*)+$/D', $type) !== 1 || !is_array($entry['data'] ?? null)) {
                $diagnostics->error(['keyword' => 'events'], 'An event needs a dotted snake_case type and a data schema.');
                continue;
            }
            $data = $validator->clean($entry['data'], ['event_type' => $type], '', []);
            if ($data === null) continue;
            $event = ['data' => SchemaNormalizer::normalize($data)];
            if (isset($events[$type]) && $events[$type] != $event) {
                $diagnostics->error(['event_type' => $type], 'Conflicting event contracts were excluded.');
                $conflicts[$type] = true;
            }
            $events[$type] = $event;
        }
        foreach ($conflicts as $type => $_) unset($events[$type]);
        ksort($events, SORT_STRING);
        return $events;
    }

    /** @return list<array{type: string, data: array<string, mixed>}> */
    private static function builtins(): array
    {
        $id = ['type' => 'integer', 'minimum' => 1, 'maximum' => 9007199254740991, 'required' => true];
        $dependencies = ['type' => 'object', 'nullable' => true, 'additionalProperties' => [
            'type' => 'array', 'items' => array_diff_key($id, ['required' => true]),
        ]];
        $post = ['type' => 'object', 'properties' => [
            'post_id' => $id, 'post_type' => ['type' => 'string', 'required' => true],
            'affected_terms' => $dependencies, 'url' => ['type' => 'string'],
        ]];
        $term = ['type' => 'object', 'properties' => [
            'term_id' => $id, 'taxonomy' => ['type' => 'string', 'required' => true],
            'post_types' => ['type' => 'array', 'items' => ['type' => 'string'], 'required' => true],
            'count' => ['type' => 'number', 'minimum' => 0, 'required' => true],
            'affected_terms' => $dependencies, 'url' => ['type' => 'string'],
        ]];
        $events = [];
        foreach (['created', 'updated', 'trashed', 'deleted'] as $action) $events[] = ['type' => 'post.' . $action, 'data' => $post];
        foreach (['created', 'updated', 'deleted'] as $action) $events[] = ['type' => 'term.' . $action, 'data' => $term];
        foreach (['site', 'brand', 'identity', 'authors', 'crawling', 'headless', 'integration'] as $key) {
            $events[] = ['type' => 'settings.' . $key . '.updated', 'data' => ['type' => 'null']];
        }
        foreach (['post_type', 'taxonomy'] as $key) $events[] = ['type' => 'settings.' . $key . '.updated', 'data' => [
            'type' => 'object', 'properties' => ['key' => ['type' => 'string', 'required' => true]],
        ]];
        foreach (['created', 'updated', 'deleted'] as $action) $events[] = ['type' => 'registration.' . $action, 'data' => [
            'type' => 'object', 'properties' => [
                'kind' => ['type' => 'string', 'required' => true], 'key' => ['type' => 'string', 'required' => true], 'mode' => ['type' => 'string'],
            ],
        ]];
        return $events;
    }
}
