import { expect, test, vi } from "vitest"
import { HeadersStorage } from "../../adapters/headers"
import { createNextHeadersInterface } from "./utils"

const { headers } = vi.hoisted(() => ({ headers: vi.fn() }))
vi.mock("next/headers", () => ({ headers }))

test("Next headers are read only when used and awaited afresh for each visitor", async () => {
	headers
		.mockResolvedValueOnce(new Headers({ authorization: "Bearer a" }))
		.mockResolvedValueOnce(new Headers({ authorization: "Bearer b" }))
	const store = new HeadersStorage(createNextHeadersInterface())
	expect(headers).not.toHaveBeenCalled()
	expect(await store.get("authorization")).toBe("Bearer a")
	expect(await store.get("authorization")).toBe("Bearer b")
	expect(headers).toHaveBeenCalledTimes(2)
})
