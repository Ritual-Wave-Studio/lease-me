import { describe, expect, it } from "vitest";
import { memoryCache } from "../src/adapters/cachedJacobs";
import { rentedListings } from "../src/adapters/rentedListings";

describe("rentedListings", () => {
  it("marca un anuncio como rentado y lo reconoce entre otros", async () => {
    const rented = rentedListings(memoryCache());
    await rented.mark("a");
    expect([...(await rented.among(["a", "b"]))]).toEqual(["a"]);
  });

  it("si el almacén falla al leer, no da nada por rentado", async () => {
    const broken = { get: async () => { throw new Error("caído"); }, set: async () => {} };
    expect((await rentedListings(broken).among(["a"])).size).toBe(0);
  });
});
