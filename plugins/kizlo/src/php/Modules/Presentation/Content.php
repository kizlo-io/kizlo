<?php

namespace Kizlo\Modules\Presentation;

/** Public API values, including the normalization previously performed by SDK formatters. */
final class Content
{
    /**
     * Let WordPress filter final fields after its controller supplies the complete native input.
     * @template T
     * @param callable(): T $read
     * @return T
     */
    public static function withFullFields(\WP_REST_Request $request, callable $read): mixed
    {
        $fields = $request->get_param('_fields');
        unset($request['_fields']);
        try { return $read(); }
        finally { if ($fields !== null) $request->set_param('_fields', $fields); }
    }

    public static function timestamp(?string $date): ?int
    {
        if (!$date) return null;
        $value = strtotime($date . (preg_match('/(?:Z|[+-]\d\d:\d\d)$/', $date) ? '' : 'Z'));
        return $value === false ? null : $value * 1000;
    }

    public static function metadata(mixed $value): object
    {
        $result = [];
        foreach ((array) $value as $key => $entry) {
            if ($entry === null || $entry === false || $entry === 0 || $entry === 0.0 || $entry === '') continue;
            $result[$key] = is_string($entry) ? $entry : wp_json_encode($entry, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
        return (object) $result;
    }

    public static function collection(array $items, \WP_REST_Response $response, \WP_REST_Request $request): array
    {
        $headers = array_change_key_case($response->get_headers(), CASE_LOWER);
        $page = max(1, (int) ($request->get_param('page') ?? 1));
        $total = (int) ($headers['x-wp-total'] ?? count($items));
        $pages = (int) ($headers['x-wp-totalpages'] ?? ($total > 0 ? 1 : 0));
        return ['items' => $items, 'meta' => [
            'page' => $page, 'total_items' => $total, 'total_pages' => $pages,
            'next_page' => $pages > $page ? $page + 1 : null, 'prev_page' => $page > 1 ? $page - 1 : null,
            'has_next_page' => $pages > $page, 'has_prev_page' => $page > 1,
        ]];
    }

    public static function seo(array $data): array
    {
        $head = $data['head'];
        $head['article'] = $head['article'] === null ? null : array_replace([
            'author' => '', 'author_url' => '', 'modified_time' => '', 'published_time' => '', 'section' => '', 'tags' => [],
        ], $head['article']);
        $head['og'] = array_replace(['description' => '', 'image' => null], $head['og']);
        $head['twitter'] = array_replace(['description' => '', 'image' => null, 'image_alt' => null], $head['twitter']);
        foreach (['max-snippet' => 'max_snippet', 'max-image-preview' => 'max_image_preview', 'max-video-preview' => 'max_video_preview'] as $from => $to) {
            $head['robots'][$to] = $head['robots'][$from];
            unset($head['robots'][$from]);
        }
        return ['head' => $head, 'schema' => ['@context' => 'https://schema.org', '@graph' => $data['schema']['@graph']]];
    }

    public static function post(array $data, bool $preview = false, bool $page = false): array
    {
        $kizlo = $data['kizlo'] ?? null;
        $author = $kizlo['author'] ?? null;
        if ($author) $author['avatar_url'] = $author['avatar_url'] ?: null;
        $result = [
            'id' => $data['id'], 'slug' => $data['slug'], 'url' => $kizlo['url'] ?? $data['link'],
            'parent' => ($data['parent'] ?? 0) ?: null, 'title' => ($data['title']['rendered'] ?? '') !== '' ? $data['title']['rendered'] : null,
            'content' => $kizlo === null ? null : ($data['content']['rendered'] ?? null), 'excerpt' => $kizlo === null ? null : ($data['excerpt']['rendered'] ?? null),
            'protected' => $kizlo === null, 'preview' => $preview, 'status' => in_array($data['status'], ['publish', 'future', 'draft', 'pending', 'private'], true) ? $data['status'] : 'draft',
            'featured_media' => $kizlo['featured_media'] ?? null, 'comments_enabled' => ($data['comment_status'] ?? '') === 'open',
            'author' => $author, 'seo' => isset($kizlo['seo']) ? self::seo($kizlo['seo']) : null,
            'custom' => $kizlo === null ? null : (object) ($kizlo['custom'] ?? []),
            'created_at' => self::timestamp($data['date_gmt']) ?? self::timestamp($data['modified_gmt']) ?? 0,
            'updated_at' => self::timestamp($data['modified_gmt']) ?? 0, 'meta' => self::metadata($data['meta'] ?? []),
        ];
        return $page ? $result + ['menu_order' => $data['menu_order'], 'template' => $data['template']]
            : $result + ['sticky' => $data['sticky'] ?? false, 'format' => $data['format'] ?? 'standard', 'tags' => $kizlo['tags'] ?? [], 'categories' => $kizlo['categories'] ?? []];
    }

    public static function term(array $data, bool $hierarchical): array
    {
        $result = ['id' => $data['id'], 'name' => $data['name'], 'slug' => $data['slug'], 'url' => $data['link'],
            'description' => $data['description'] !== '' ? $data['description'] : null, 'post_count' => $data['count'],
            'seo' => isset($data['kizlo']['seo']) ? self::seo($data['kizlo']['seo']) : null,
            'custom' => (object) ($data['kizlo']['custom'] ?? []), 'meta' => self::metadata($data['meta'] ?? [])];
        return $hierarchical ? $result + ['parent' => ($data['parent'] ?? 0) ?: null] : $result;
    }

    public static function comment(array $data): ?array
    {
        $post = $data['kizlo']['post'] ?? null;
        if (!$post) return null;
        $author = $data['kizlo']['author'] ?? null;
        if ($author) $author['avatar_url'] = $author['avatar_url'] ?: null;
        return ['id' => $data['id'], 'author' => $author, 'content' => $data['content']['rendered'],
            'is_approved' => $data['status'] === 'approved', 'parent_id' => $data['parent'],
            'post' => ['id' => $post['id'], 'image' => $post['featured_image'] ?? null, 'title' => $post['title'], 'slug' => $post['slug']],
            'posted_at' => self::timestamp($data['date_gmt']) ?? 0, 'reply_count' => $data['kizlo']['reply_count']];
    }

    public static function menu(array $items, int $parent = 0, array $ancestors = []): array
    {
        $children = array_values(array_filter($items, static fn(array $item): bool => $item['parent'] === $parent && !in_array($item['id'], $ancestors, true)));
        usort($children, static fn(array $a, array $b): int => $a['menu_order'] <=> $b['menu_order']);
        return array_map(static function (array $item) use ($items, $parent, $ancestors): array {
            $nested = self::menu($items, $item['id'], [...$ancestors, $item['id']]);
            $url = trim($item['url']);
            $href = $url === '' ? '/' : ($item['object'] === 'custom' ? $url : (wp_parse_url($url, PHP_URL_PATH) ?: '/'));
            return ['id' => $item['id'], 'parent' => $parent ?: null, 'type' => $item['object'], 'object_id' => $item['object_id'],
                'href' => $href, 'name' => $item['title']['rendered'], 'description' => $item['description'], 'target' => $item['target'],
                'classes' => array_values(array_filter($item['classes'])), 'attr_title' => $item['attr_title'], 'xfn' => array_values(array_filter($item['xfn'])),
                'order' => $item['menu_order'], 'invalid' => $item['invalid'], 'items' => $nested, 'has_items' => count($nested) > 0,
                'meta' => self::metadata($item['meta'] ?? [])];
        }, $children);
    }
}
