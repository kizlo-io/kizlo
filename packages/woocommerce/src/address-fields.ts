/** Identity shared by Store API address serialization and storefront bindings. */
export const CoreAddressFieldKeys = {
	first_name: "first_name",
	last_name: "last_name",
	company: "company",
	address_1: "address_1",
	address_2: "address_2",
	city: "city",
	state: "state",
	postcode: "postcode",
	country: "country",
	phone: "phone",
} as const
export type CoreAddressValues = { [K in (typeof CoreAddressFieldKeys)[keyof typeof CoreAddressFieldKeys]]?: string }
