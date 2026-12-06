import { describe, expectTypeOf, it } from "vitest"
import type { Category, CategoryCustomFields } from "./category/schema"
import type { Page, PageCustomFields } from "./page/schema"
import type { Post, PostCustomFields } from "./post/schema"
import type { Tag, TagCustomFields } from "./tag/schema"
import type { WP_CustomFields } from "./wordpress"

describe("site-typed custom fields", () => {
	it("preserves the generated field names and values on public content models", () => {
		expectTypeOf<NonNullable<Post["custom"]>>().toEqualTypeOf<{ company_name: string }>()
		expectTypeOf<NonNullable<Page["custom"]>>().toEqualTypeOf<{ featured: boolean }>()
		expectTypeOf<Category["custom"]>().toEqualTypeOf<{ blurb: string }>()
		expectTypeOf<Tag["custom"]>().toEqualTypeOf<{ rank: number | null }>()
	})

	it("maps models through canonical managed-content schemas", () => {
		expectTypeOf<PostCustomFields>().toEqualTypeOf<WP_CustomFields<"kizlo.post_types.post">>()
		expectTypeOf<PageCustomFields>().toEqualTypeOf<WP_CustomFields<"kizlo.post_types.page">>()
		expectTypeOf<CategoryCustomFields>().toEqualTypeOf<WP_CustomFields<"kizlo.taxonomies.category">>()
		expectTypeOf<TagCustomFields>().toEqualTypeOf<WP_CustomFields<"kizlo.taxonomies.post_tag">>()
	})
})
