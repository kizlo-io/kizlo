import { expect, test } from "vitest"
import { ListSitemapUrlInput } from "./schema"
import { renderJsonLd } from "./utils"

/** The shape the plugin emits for a page with no optional SEO data populated. */
function minimalSeo() {
	return { schema: { "@context": "https://schema.org" as const, "@graph": [] as Record<string, unknown>[] } }
}

test("renderJsonLd serializes a populated graph and skips an empty one", () => {
	expect(renderJsonLd(minimalSeo().schema)).toBeNull()

	const schema = { "@context": "https://schema.org" as const, "@graph": [{ "@type": "Article", headline: "Hello" }] }
	expect(renderJsonLd(schema)).toBe(JSON.stringify(schema))
})

test("ListSitemapUrlInput requires a key for keyed types but not for author", () => {
	expect(ListSitemapUrlInput.parse({ type: "author" })).toEqual({ type: "author" })
	expect(ListSitemapUrlInput.parse({ type: "post_type", key: "post" })).toEqual({ type: "post_type", key: "post" })
	expect(() => ListSitemapUrlInput.parse({ type: "post_type" })).toThrow()
})

test("ListSitemapUrlInput coerces the page query string", () => {
	expect(ListSitemapUrlInput.parse({ type: "author", page: "2" })).toEqual({ type: "author", page: 2 })
})
