import { defineFixture, type SeedContext } from "../cli/wp/types"
import { WP_CORE_BASE } from "../wordpress/constants"

interface SeedPost {
	slug: string
	title: string
	content: string
	comments?: Array<{ author: string; email: string; content: string }>
}

const POSTS: SeedPost[] = [
	{
		slug: "hello-world-test",
		title: "Hello World Test",
		content: "First seeded post.",
		comments: [{ author: "customer", email: "customer@example.com", content: "Seed comment" }],
	},
	{ slug: "second-test-post", title: "Second Test Post", content: "Second seeded post." },
]

async function upsertPost(ctx: SeedContext, post: SeedPost): Promise<number> {
	const existing = await ctx.service.get<Array<{ id: number }>, string>("/posts", {
		base: WP_CORE_BASE,
		searchParams: { slug: post.slug, per_page: 1 },
	})
	if (existing.error) throw existing.error
	if (existing.data[0]) return existing.data[0].id

	const created = await ctx.service.post<{ id: number }, string>("/posts", {
		base: WP_CORE_BASE,
		body: {
			slug: post.slug,
			title: post.title,
			content: post.content,
			status: "publish",
			author: ctx.adminId,
		},
	})
	if (created.error) throw created.error
	return created.data.id
}

async function seedComments(ctx: SeedContext, post_id: number, comments: SeedPost["comments"]): Promise<void> {
	if (!comments?.length) return
	const existing = await ctx.service.get<unknown[], string>("/comments", {
		base: WP_CORE_BASE,
		searchParams: { post: post_id, per_page: 1 },
	})
	if (existing.error) throw existing.error
	if (existing.data.length > 0) return

	for (const comment of comments) {
		const created = await ctx.service.post<unknown, string>("/comments", {
			base: WP_CORE_BASE,
			body: {
				post: post_id,
				content: comment.content,
				author_name: comment.author,
				author_email: comment.email,
				status: "approve",
			},
		})
		if (created.error) throw created.error
	}
}

/** Core post fixture: seeds sample posts + comments so the post/comment suites have content to read. */
export function postFixture() {
	return defineFixture({
		name: "post",
		async seed(ctx) {
			let post_id = 0
			for (const post of POSTS) {
				const id = await upsertPost(ctx, post)
				if (!post_id) post_id = id
				await seedComments(ctx, id, post.comments)
			}
			return { post_id }
		},
	})
}
