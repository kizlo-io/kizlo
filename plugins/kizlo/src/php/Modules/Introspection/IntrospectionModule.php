<?php

namespace Kizlo\Modules\Introspection;

class IntrospectionModule
{
    public function register(): void
    {
        (new \Kizlo\Modules\Presentation\PresentationModule())->register();
        (new \Kizlo\Modules\Presentation\PublicTerms())->register();
        (new IntrospectionController())->register();
    }
}
