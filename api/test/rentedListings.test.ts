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

  it("usa getMany si el almacén lo tiene (una consulta para muchos)", async () => {
    let many = 0;
    const cache = { get: async () => { throw new Error("no debería"); }, set: async () => {}, getMany: async (keys: string[]) => {
      many += 1;
      return new Map(keys.filter((k) => k === "rentado|b").map((k) => [k, { value: true, storedAt: 0 }]));
    } };
    expect([...(await rentedListings(cache).among(["a", "b"]))]).toEqual(["b"]);
    expect(many).toBe(1);
  });
});
