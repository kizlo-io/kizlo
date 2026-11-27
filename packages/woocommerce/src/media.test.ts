import type { MediaImage } from "@kizlo/shared"
import { expectTypeOf, test } from "vitest"
import type { CartItem } from "./cart/schema"
import type { Product, ProductFiltersTaxonomyTerm } from "./product/schema"

test("product and cart images use the shared image member", () => {
	expectTypeOf<Product["images"][number]>().toEqualTypeOf<MediaImage>()
	expectTypeOf<CartItem["images"][number]>().toEqualTypeOf<MediaImage>()
	expectTypeOf<ProductFiltersTaxonomyTerm["image"]>().toEqualTypeOf<MediaImage | null>()
})
