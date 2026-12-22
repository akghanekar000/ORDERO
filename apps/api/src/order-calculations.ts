import { Decimal } from "decimal.js";

export interface OrderLineInput {
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxPercent: string;
}

export interface CalculatedLine {
  quantity: Decimal;
  unitPrice: Decimal;
  discountPercent: Decimal;
  discountAmount: Decimal;
  taxPercent: Decimal;
  taxAmount: Decimal;
  lineTotal: Decimal;
}

const money = (value: Decimal): Decimal => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const nonNegative = (value: string): Decimal => {
  const decimal = new Decimal(value);
  if (!decimal.isFinite() || decimal.isNegative()) throw new Error("Amounts must be finite and non-negative.");
  return decimal;
};

export function calculateOrderLine(input: OrderLineInput): CalculatedLine {
  const quantity = nonNegative(input.quantity);
  const unitPrice = nonNegative(input.unitPrice);
  const discountPercent = nonNegative(input.discountPercent);
  const taxPercent = nonNegative(input.taxPercent);
  if (quantity.isZero()) throw new Error("Quantity must be greater than zero.");
  if (discountPercent.gt(100) || taxPercent.gt(100)) throw new Error("Percentages must not exceed 100.");

  const gross = quantity.mul(unitPrice);
  const discountAmount = money(gross.mul(discountPercent).div(100));
  const taxable = gross.minus(discountAmount);
  const taxAmount = money(taxable.mul(taxPercent).div(100));
  return {
    quantity, unitPrice, discountPercent, discountAmount, taxPercent, taxAmount,
    lineTotal: money(taxable.plus(taxAmount)),
  };
}

export function calculateOrderTotals(
  lines: readonly CalculatedLine[],
  shippingCharges: string,
  otherCharges: string,
) {
  const subtotal = money(lines.reduce((sum, line) => sum.plus(line.quantity.mul(line.unitPrice)), new Decimal(0)));
  const discountTotal = money(lines.reduce((sum, line) => sum.plus(line.discountAmount), new Decimal(0)));
  const taxTotal = money(lines.reduce((sum, line) => sum.plus(line.taxAmount), new Decimal(0)));
  const shipping = money(nonNegative(shippingCharges));
  const other = money(nonNegative(otherCharges));
  return {
    subtotal, discountTotal, taxTotal, shippingCharges: shipping, otherCharges: other,
    total: money(subtotal.minus(discountTotal).plus(taxTotal).plus(shipping).plus(other)),
  };
}
