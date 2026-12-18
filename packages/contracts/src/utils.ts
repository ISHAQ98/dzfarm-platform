/** Price after a percentage discount, rounded to cents. */
export function applyDiscount(price: number, discountPercent = 0): number {
  const pct = Math.min(Math.max(discountPercent, 0), 100);
  return Math.round(price * (1 - pct / 100) * 100) / 100;
}

/** Turn any title into a URL slug that satisfies `slugSchema`. */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
}
