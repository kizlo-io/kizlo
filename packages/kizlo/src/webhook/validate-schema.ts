import z from "zod/v4"

/** Zod's JSON Schema importer omits collection constraints, so validate those before union selection too. */
export function eventDataValidator(schema: Record<string, unknown>): z.ZodType<unknown> {
	const root = schema
	type Check = (value: unknown, level?: number) => boolean
	const cache = new Map<object, Check>()
	const compile = (schema: Record<string, unknown>, depth = 0): Check => {
		const existing = cache.get(schema)
		if (existing) return existing
		let validate: Check
		const check: Check = (value, level = 0) => level <= 128 && validate(value, level + 1)
		cache.set(schema, check)
		if (typeof schema.$ref === "string") {
			if (!schema.$ref.startsWith("#/")) throw new TypeError("Event schemas require local references")
			let target: unknown = root
			for (const part of schema.$ref.slice(2).split("/")) {
				const key = part.replace(/~1/g, "/").replace(/~0/g, "~")
				if (!target || typeof target !== "object" || !Object.hasOwn(target, key))
					throw new TypeError(`Unknown event schema reference: ${schema.$ref}`)
				target = Reflect.get(target, key)
			}
			validate = compile(target as Record<string, unknown>, depth + 1)
			return check
		}
		if (depth > 128) throw new TypeError("Event schemas cannot exceed 128 levels")
		const {
			properties,
			patternProperties,
			additionalProperties,
			items,
			anyOf,
			oneOf,
			allOf,
			required,
			$defs: _definitions,
			...primitive
		} = schema
		const base = z.fromJSONSchema({
			...primitive,
			...(schema.type === "object" ? { additionalProperties: true } : {}),
			...(schema.type === "array" ? { items: {} } : {}),
		} as Parameters<typeof z.fromJSONSchema>[0])
		const child = (value: unknown) => compile(value as Record<string, unknown>, depth + 1)
		const fields = Object.entries((properties ?? {}) as Record<string, Record<string, unknown>>).map(
			([key, value]) => [key, child(value)] as const,
		)
		const patterns = Object.entries((patternProperties ?? {}) as Record<string, Record<string, unknown>>).map(
			([pattern, value]) => [new RegExp(pattern), child(value)] as const,
		)
		const additional = typeof additionalProperties === "object" && additionalProperties !== null ? child(additionalProperties) : undefined
		const item = items && typeof items === "object" ? child(items) : undefined
		const any = Array.isArray(anyOf) ? anyOf.map(child) : undefined
		const one = Array.isArray(oneOf) ? oneOf.map(child) : undefined
		const all = Array.isArray(allOf) ? allOf.map(child) : undefined
		validate = (value, level = 0) => {
			if (!base.safeParse(value).success) return false
			if (any && !any.some((check) => check(value, level))) return false
			if (one && one.filter((check) => check(value, level)).length !== 1) return false
			if (all && !all.every((check) => check(value, level))) return false
			if (Array.isArray(value)) {
				if (item && !value.every((entry) => item(entry, level))) return false
				if (schema.uniqueItems) {
					try {
						if (new Set(value.map((entry) => canonical(entry))).size !== value.length) return false
					} catch {
						return false
					}
				}
			} else if (value !== null && typeof value === "object") {
				const object = value as Record<string, unknown>
				const keys = Object.keys(object)
				if (typeof schema.minProperties === "number" && keys.length < schema.minProperties) return false
				if (typeof schema.maxProperties === "number" && keys.length > schema.maxProperties) return false
				if (Array.isArray(required) && required.some((key) => !Object.hasOwn(object, key))) return false
				for (const [key, check] of fields) if (Object.hasOwn(object, key) && !check(object[key], level)) return false
				for (const key of keys) {
					let described = fields.some(([field]) => field === key)
					for (const [pattern, check] of patterns)
						if (pattern.test(key)) {
							described = true
							if (!check(object[key], level)) return false
						}
					if (!described && (additionalProperties === false || (additional && !additional(object[key], level)))) return false
				}
			}
			return true
		}
		return check
	}
	const validate = compile(schema)
	return z.custom((value) => validate(value), "Invalid generated event payload")
}

function canonical(value: unknown, depth = 0): string {
	if (depth > 128) throw new TypeError("Event values cannot exceed 128 levels")
	if (Array.isArray(value)) return `[${value.map((entry) => canonical(entry, depth + 1)).join(",")}]`
	if (value && typeof value === "object")
		return `{${Object.keys(value)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${canonical(Reflect.get(value, key), depth + 1)}`)
			.join(",")}}`
	return JSON.stringify(value) ?? "undefined"
}
