import { describe, it, expect } from "vitest";
import { Money, MoneyError, MONEY_SCALE } from "@/lib/money";

describe("Money", () => {
  describe("the float errors this type exists to remove", () => {
    it("adds 0.1 + 0.2 to exactly 0.30", () => {
      // Native: 0.1 + 0.2 === 0.30000000000000004
      expect(0.1 + 0.2).not.toBe(0.3);
      expect(Money.fromString("0.1").add(Money.fromString("0.2")).toString(2)).toBe("0.30");
    });

    it("does not drift when summing a thousand line items", () => {
      let native = 0;
      let exact = Money.zero();
      for (let i = 0; i < 1000; i++) {
        native += 0.01;
        exact = exact.add(Money.fromString("0.01"));
      }
      expect(native).not.toBe(10);
      expect(exact.toString(2)).toBe("10.00");
    });

    it("normalises float noise already present in the legacy Float columns", () => {
      expect(Money.fromNumber(0.1 + 0.2).toString(4)).toBe("0.3000");
    });
  });

  describe("construction", () => {
    it("round-trips decimal strings at full scale", () => {
      expect(Money.fromString("-12.3456").toString(4)).toBe("-12.3456");
      expect(Money.fromString("999999999999999.9999").toString(4)).toBe("999999999999999.9999");
    });

    it("handles numbers JavaScript renders in exponential form", () => {
      expect(Money.fromNumber(1e-7).toString(4)).toBe("0.0000");
      expect(Money.fromNumber(1.5e3).toString(2)).toBe("1500.00");
    });

    it("rounds sub-scale input rather than truncating it", () => {
      expect(Money.fromString("0.00005").toString(4)).toBe("0.0001");
      expect(Money.fromString("0.00004").toString(4)).toBe("0.0000");
      expect(Money.fromString("-0.00005").toString(4)).toBe("-0.0001");
    });

    it("never renders negative zero", () => {
      expect(Money.fromString("-0.00").toString(2)).toBe("0.00");
    });

    it("rejects values it cannot represent", () => {
      expect(() => Money.fromString("abc")).toThrow(MoneyError);
      expect(() => Money.fromNumber(NaN)).toThrow(MoneyError);
      expect(() => Money.fromNumber(Infinity)).toThrow(MoneyError);
    });
  });

  describe("rounding", () => {
    it("HALF_UP goes away from zero symmetrically", () => {
      expect(Money.fromString("2.005").round(2, "HALF_UP").toString(2)).toBe("2.01");
      expect(Money.fromString("-2.005").round(2, "HALF_UP").toString(2)).toBe("-2.01");
    });

    it("HALF_EVEN breaks ties toward the even neighbour", () => {
      expect(Money.fromString("2.005").round(2, "HALF_EVEN").toString(2)).toBe("2.00");
      expect(Money.fromString("2.015").round(2, "HALF_EVEN").toString(2)).toBe("2.02");
    });

    it("DOWN truncates toward zero on both signs", () => {
      expect(Money.fromString("2.999").round(2, "DOWN").toString(2)).toBe("2.99");
      expect(Money.fromString("-2.999").round(2, "DOWN").toString(2)).toBe("-2.99");
    });

    it("UP moves away from zero for any remainder", () => {
      expect(Money.fromString("2.001").round(2, "UP").toString(2)).toBe("2.01");
    });

    it("refuses a precision it cannot hold", () => {
      expect(() => Money.fromString("1").round(MONEY_SCALE + 1)).toThrow(MoneyError);
      expect(() => Money.fromString("1").round(-1)).toThrow(MoneyError);
    });
  });

  describe("arithmetic", () => {
    it("multiplies a price by a whole quantity without per-step drift", () => {
      expect(Money.fromString("19.99").multiply(3).toString(2)).toBe("59.97");
    });

    it("multiplies by a fractional quantity", () => {
      // Fractional stock units are real here: 0.5 l of oil.
      expect(Money.fromString("12.50").multiply("0.5").toString(2)).toBe("6.25");
    });

    it("keeps sub-cent unit prices meaningful at quantity", () => {
      expect(Money.fromString("0.0125").multiply(1000).toString(2)).toBe("12.50");
    });

    it("divides with explicit rounding", () => {
      expect(Money.fromString("100.00").divide(3).toString(4)).toBe("33.3333");
      expect(() => Money.fromString("1").divide(0)).toThrow(MoneyError);
    });

    it("sums an empty list to zero", () => {
      expect(Money.sum([]).toString(2)).toBe("0.00");
    });
  });

  describe("allocate", () => {
    it("splits an indivisible amount so the parts sum back exactly", () => {
      const parts = Money.fromString("100.00").allocate([1, 1, 1]);
      expect(parts.map((p) => p.toString(2))).toEqual(["33.34", "33.33", "33.33"]);
      expect(Money.sum(parts).toString(2)).toBe("100.00");
    });

    it("distributes by weight", () => {
      const parts = Money.fromString("0.05").allocate([3, 7]);
      expect(Money.sum(parts).toString(2)).toBe("0.05");
    });

    it("stays exact for negative amounts (credits and reversals)", () => {
      const parts = Money.fromString("-100.00").allocate([1, 1, 1]);
      expect(Money.sum(parts).toString(2)).toBe("-100.00");
    });

    it("still balances when there is less than one unit per share", () => {
      const parts = Money.fromString("0.01").allocate([1, 1, 1, 1, 1]);
      expect(Money.sum(parts).toString(2)).toBe("0.01");
    });

    it("falls back to an even split when every weight is zero", () => {
      const parts = Money.fromString("9.99").allocate([0, 0, 0]);
      expect(Money.sum(parts).toString(2)).toBe("9.99");
    });

    it("rejects negative weights and empty allocations", () => {
      expect(() => Money.fromString("1").allocate([])).toThrow(MoneyError);
      expect(() => Money.fromString("1").allocate([-1, 2])).toThrow(MoneyError);
    });
  });

  describe("comparison", () => {
    it("compares without float tolerance", () => {
      expect(Money.fromString("1.00").lessThan(Money.fromString("1.01"))).toBe(true);
      expect(Money.fromString("1.10").equals(Money.fromNumber(1.1))).toBe(true);
      expect(Money.fromString("0").isZero()).toBe(true);
      expect(Money.fromString("-1").isNegative()).toBe(true);
    });
  });

  describe("serialisation", () => {
    it("serialises to a decimal string, not a float", () => {
      expect(JSON.parse(JSON.stringify({ v: Money.fromString("1.5") })).v).toBe("1.5000");
    });

    it("round-trips through the scaled integer used for persistence", () => {
      const original = Money.fromString("1234.5678");
      expect(Money.fromScaledInt(original.toScaledInt()).toString(4)).toBe("1234.5678");
    });
  });
});
