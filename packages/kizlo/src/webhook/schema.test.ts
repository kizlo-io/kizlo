import { expect, test } from "vitest"
import { eventIntrospection } from "../../../../introspection"
import { eventValidator } from "."

test("generated built-in contracts validate their data without duplicated SDK schemas", () => {
	const post = eventValidator(eventIntrospection["post.updated"])
	expect(post.safeParse({ post_id: 42, post_type: "post", affected_terms: { category: [2] } }).success).toBe(true)
	expect(post.safeParse({ post_id: "42", post_type: "post" }).success).toBe(false)
	expect(post.safeParse({ post_id: 0, post_type: "post" }).success).toBe(false)
	const setting = eventValidator(eventIntrospection["settings.site.updated"])
	expect(setting.safeParse(null).success).toBe(true)
	expect(setting.safeParse({}).success).toBe(false)
})
