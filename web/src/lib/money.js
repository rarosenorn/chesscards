const isFree = price => Number(price) === 0;

// the author's part of a sale after VAT and the payment fee
const AUTHOR_SHARE = 0.75;

const dollars = amount => amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatPrice = price => isFree(price) ? "Free" : `$${dollars(Number(price))}`;

const formatCents = cents => `${cents < 0 ? "-" : ""}$${dollars(Math.abs(cents) / 100)}`;

export { isFree, formatPrice, formatCents, AUTHOR_SHARE }
