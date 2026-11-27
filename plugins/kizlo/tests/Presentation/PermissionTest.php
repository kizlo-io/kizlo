<?php

namespace Kizlo\Tests\Presentation;

use Kizlo\Modules\Introspection\ManagedContent;
use Kizlo\Tests\TestCase;
use WP_Error;
use WP_REST_Request;
use WP_REST_Server;

class DeniedTermsController extends \WP_REST_Terms_Controller
{
    public static mixed $permission = false;
    public function get_items_permissions_check($request) { return self::$permission; }
    public function get_item_permissions_check($request) { return self::$permission; }
}

class DeniedPostsController extends \WP_REST_Posts_Controller
{
    public static mixed $permission = false;
    public function get_items_permissions_check($request) { return self::$permission; }
    public function get_item_permissions_check($request) { return self::$permission; }
}

final class PermissionTest extends TestCase
{
    public function test_public_reads_honor_custom_controller_denials(): void
    {
        wp_set_current_user(0);
        $taxonomy = get_taxonomy('category');
        $postType = get_post_type_object('post');
        $termController = $taxonomy->rest_controller_class;
        $postController = $postType->rest_controller_class;
        $taxonomy->rest_controller_class = DeniedTermsController::class;
        $postType->rest_controller_class = DeniedPostsController::class;
        $term = self::factory()->term->create(['taxonomy' => 'category']);
        $post = self::factory()->post->create(['post_status' => 'publish']);
        try {
            ManagedContent::flush();
            (new \Kizlo\Modules\Presentation\PublicTerms())->register();
            (new \Kizlo\Modules\PostType\PublicContentApi())->register();
            global $wp_rest_server;
            $wp_rest_server = new WP_REST_Server();
            do_action('rest_api_init', $wp_rest_server);
            foreach ([false, null, new WP_Error('custom_denied', 'Denied', ['status' => 403])] as $permission) {
                DeniedTermsController::$permission = $permission;
                DeniedPostsController::$permission = $permission;
                foreach (['/content/taxonomies/category', '/content/taxonomies/category/' . $term, '/content/post', '/content/post/' . $post] as $route) {
                    $response = rest_do_request(new WP_REST_Request('GET', '/kizlo/v1' . $route));
                    $this->assertSame($permission instanceof WP_Error ? 'custom_denied' : 'rest_forbidden', $response->get_data()['code'], $route);
                    $this->assertSame($permission instanceof WP_Error ? 403 : 401, $response->get_status(), $route);
                }
            }
            DeniedTermsController::$permission = true;
            DeniedPostsController::$permission = true;
            foreach (['/content/taxonomies/category', '/content/taxonomies/category/' . $term, '/content/post', '/content/post/' . $post] as $route) {
                $response = rest_do_request(new WP_REST_Request('GET', '/kizlo/v1' . $route));
                $this->assertSame(200, $response->get_status(), $route);
            }
        } finally {
            $taxonomy->rest_controller_class = $termController;
            $postType->rest_controller_class = $postController;
            ManagedContent::flush();
        }
    }
}
