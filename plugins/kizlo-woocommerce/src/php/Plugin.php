<?php

namespace Kizlo\WooCommerce;

use Kizlo\WooCommerce\Modules\Admin\AttributeSwatch;
use Kizlo\WooCommerce\Modules\Barcode\BarcodeModule;
use Kizlo\WooCommerce\Modules\Cart\CartModule;
use Kizlo\WooCommerce\Modules\Checkout\CheckoutRedirectModule;
use Kizlo\WooCommerce\Modules\Checkout\AdditionalFieldsModule;
use Kizlo\WooCommerce\Modules\Checkout\PayPageModule;
use Kizlo\WooCommerce\Modules\Contract\ContractModule;
use Kizlo\WooCommerce\Modules\Contract\StorefrontApi;
use Kizlo\WooCommerce\Modules\Customer\CustomerModule;
use Kizlo\WooCommerce\Modules\Integration\CoreIntegration;
use Kizlo\WooCommerce\Modules\Order\OrderModule;
use Kizlo\WooCommerce\Modules\Product\ProductModule;
use Kizlo\WooCommerce\Modules\Storefront\StorefrontModule;
use Kizlo\WooCommerce\Modules\TaxId\TaxIdModule;
use Kizlo\WooCommerce\Modules\Variation\VariationListener;
use Kizlo\WooCommerce\Modules\WooCommerce\WooCommerceModule;
use YahnisElsts\PluginUpdateChecker\v5\PucFactory;

class Plugin
{
    private static ?Plugin $instance = null;

    /**
     * @var array<int, class-string>
     */
    private array $modules = [
        CoreIntegration::class,
        WooCommerceModule::class,
        ContractModule::class,
        StorefrontApi::class,
        ProductModule::class,
        BarcodeModule::class,
        OrderModule::class,
        CustomerModule::class,
        TaxIdModule::class,
        AdditionalFieldsModule::class,
        CartModule::class,
        StorefrontModule::class,
        AttributeSwatch::class,
        VariationListener::class,
        CheckoutRedirectModule::class,
        PayPageModule::class,
        \Kizlo\WooCommerce\Modules\Presentation\PresentationModule::class,
    ];

    private function __construct() {}

    public static function instance(): Plugin
    {
        if (is_null(self::$instance)) {
            self::$instance = new self();
        }

        return self::$instance;
    }

    public function boot(): void
    {
        PucFactory::buildUpdateChecker(
            'https://kizlo.io/plugin/updates/kizlo-woocommerce.json',
            KIZLO_WOOCOMMERCE_FILE,
            'kizlo-woocommerce'
        );

        foreach ($this->modules as $module) {
            (new $module())->register();
        }
    }
}
