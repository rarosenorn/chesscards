import { describe, it, expect } from "vitest"
import { formatCents, formatPrice } from "./money.js"

describe("dollar amounts", () => {
	it("cents: two decimals, thousands grouped, the minus before the dollar sign", () => {
		expect([0, 5, 115, 99999, 337000, 212626, -1157, -123456789].map(formatCents))
			.toEqual(["$0.00", "$0.05", "$1.15", "$999.99", "$3,370.00", "$2,126.26", "-$11.57", "-$1,234,567.89"]);
	});

	it("a price: Free at nothing, otherwise as the cents are", () => {
		expect(["0.00", "0", "5", "10.50", "999.99"].map(formatPrice)).toEqual(["Free", "Free", "$5.00", "$10.50", "$999.99"]);
	});
});
