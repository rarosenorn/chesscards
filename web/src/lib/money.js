const isFree = price => Number(price) === 0;

// the author's part of a sale after VAT and the payment fee
const AUTHOR_SHARE = 0.75;

const formatPrice = price => isFree(price) ? "Free" : `$${Number(price).toFixed(2)}`;

const formatCents = cents => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;

export { isFree, formatPrice, formatCents, AUTHOR_SHARE }
