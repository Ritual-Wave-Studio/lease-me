import type { Listing } from "./types";

/** Primer mes más depósito. Sin depósito en el anuncio se estima un mes. */
export function entryCost(listing: Pick<Listing, "price" | "deposit">): {
  amount: number;
  estimated: boolean;
} {
  if (listing.deposit === undefined) return { amount: listing.price * 2, estimated: true };
  return { amount: listing.price + listing.deposit, estimated: false };
}
