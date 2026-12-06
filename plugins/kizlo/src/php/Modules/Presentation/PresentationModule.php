<?php

namespace Kizlo\Modules\Presentation;

use WP_REST_Request;
use WP_REST_Response;

final class PresentationModule
{
    public function register(): void
    {
        Schemas::register();
        add_filter('rest_request_after_callbacks', [$this, 'present'], PHP_INT_MAX, 3);
    }

    public function present(mixed $response, mixed $server, WP_REST_Request $request): mixed
    {
        if (!$response instanceof WP_REST_Response || $response->get_status() < 200 || $response->get_status() >= 300) return $response;
        $data = $response->get_data();
        $route = $request->get_route();
        if ($route === '/kizlo/v1/seo/homepage') $response->set_data(Content::seo($data));
        if ($route === '/kizlo/v1/comments' && $request->get_method() === 'POST') $response->set_data(Content::comment($data));
        if ($route === '/kizlo/v1/seo/sitemaps') $response->set_data(array_map(static fn(array $item): array => array_replace($item, ['lastmod' => $item['lastmod'] ?? '']), $data));
        if (str_starts_with($route, '/kizlo/v1/seo/sitemaps/')) {
            if (array_is_list($data)) {
                $response->set_data(array_map(static function (array $item): array {
                    $item['images'] = array_map(static fn(array $image): array => array_replace($image, ['title' => $image['title'] ?? '']), $item['images']);
                    return $item;
                }, $data));
            } elseif (isset($data['sitemaps'])) {
                $data['sitemaps'] = array_map(static fn(array $item): array => array_replace($item, ['lastmod' => $item['lastmod'] ?? '']), $data['sitemaps']);
                $response->set_data($data);
            }
        }
        return $response;
    }

}
