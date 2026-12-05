<?php

namespace Kizlo\Modules\Presentation;

use Kizlo\Modules\Introspection\CoreCollectionParams;
use Kizlo\Modules\Introspection\CoreControllers;
use Kizlo\Modules\Introspection\ManagedTaxonomies;
use Kizlo\Modules\Introspection\RouteRegistrar;
use WP_Error;
use WP_REST_Request;
use WP_REST_Terms_Controller;

final class PublicTerms
{
    public function register(): void
    {
        // Runtime declarations schedule registration at priority 10.
        add_action('rest_api_init', [$this, 'routes'], 9);
    }

    public function routes(): void
    {
        foreach (ManagedTaxonomies::managed() as $slug => $taxonomy) {
            if (!$taxonomy->public) continue;
            $controller = \Kizlo\Modules\Introspection\CoreControllers::forTaxonomy($slug);
            $schema = Schemas::all()['kizlo.final.' . ($taxonomy->hierarchical ? 'category' : 'tag')];
            $managed = ManagedTaxonomies::schemas();
            $schema['properties']['custom'] = $managed[ManagedTaxonomies::apiId($slug) . '.item']['properties']['kizlo']['properties']['custom'];
            $id = 'kizlo.content.taxonomies.' . $slug;
            kizlo_register_route_schema($id, static fn(): array => $schema);
            foreach (['list', 'retrieve'] as $operation) {
                $single = $operation === 'retrieve';
                $properties = $single ? ['identifier' => ['type' => 'string', 'required' => true]] : CoreCollectionParams::forController($controller, '/content/taxonomies/' . $slug);
                unset($properties['context']);
                kizlo_register_route([
                    'id' => $id, 'operation' => $operation, 'access' => 'public', 'method' => 'GET',
                    'route' => '/content/taxonomies/' . $slug . ($single ? '/(?P<identifier>[^/]+)' : ''),
                    'input' => ['type' => 'object', 'properties' => $properties],
                    'responses' => ['200' => ['body' => $single ? ['$ref' => $id] : ['type' => 'object', 'properties' => ['items' => ['type' => 'array', 'items' => ['$ref' => $id], 'required' => true], 'meta' => ['$ref' => 'kizlo.final.list_metadata', 'required' => true]]]], '404' => ['body' => ['$ref' => 'kizlo.error']]],
                    'errors' => ['rest_term_invalid', 'rest_term_invalid_page_number'],
                    'callback' => static function (WP_REST_Request $request) use ($controller, $slug, $single, $taxonomy) {
                        $request->set_param('context', 'view');
                        if ($single) {
                            $identifier = (string) $request->get_param('identifier');
                            $term = ctype_digit($identifier) ? get_term((int) $identifier, $slug) : get_term_by('slug', $identifier, $slug);
                            if (!$term || is_wp_error($term)) return new WP_Error('rest_term_invalid', 'Term not found.', ['status' => 404]);
                            $request->set_param('id', $term->term_id);
                        }
                        $permission = CoreControllers::permissionError($single ? $controller->get_item_permissions_check($request) : $controller->get_items_permissions_check($request));
                        if (is_wp_error($permission)) return $permission;
                        $response = Content::withFullFields($request, static fn() => $single ? $controller->get_item($request) : $controller->get_items($request));
                        if (is_wp_error($response)) return $response;
                        $response->set_data($single ? Content::term($response->get_data(), $taxonomy->hierarchical)
                            : Content::collection(array_map(static fn(array $term): array => Content::term($term, $taxonomy->hierarchical), $response->get_data()), $response, $request));
                        foreach (array_keys($response->get_links()) as $relation) $response->remove_link($relation);
        return $response;
                    },
                ]);
            }
        }
    }
}
