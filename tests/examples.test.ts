import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { examples } from "../examples/catalog";
import { result as custom } from "../examples/custom-operation";
import { operations, result as pets } from "../examples/mock-pets";
import { result as page } from "../examples/pagination-nav";
import { result as hooks } from "../examples/react-hooks";
import { result as user } from "../examples/schema-entity";
import { result as settings } from "../examples/settings-layers";
import { result as tracedUser, trace } from "../examples/traced-get";

describe("examples", () => {
  it("reads an inline mock without a network call", () => {
    expect(pets).toEqual([{ id: "1", name: "Rex" }]);
  });

  it("generates the 13 built-ins of Apixa 3 and none of the removed ones", () => {
    expect(operations).toHaveLength(13);
    for (const removed of ["getBySlug", "search", "upsert"]) {
      expect(operations).not.toContain(removed);
    }
  });

  it("runs a custom mock read", () => {
    expect(custom).toMatchObject({ id: "1", slug: "hello-world" });
  });

  it("lets the resource timeout win in inspectSettings", () => {
    expect(settings.request.timeout).toEqual({ total: 1500 });
  });

  it("records the transport request for getById", () => {
    expect(tracedUser).toMatchObject({ id: "1", name: "Ada" });
    expect(trace).toEqual([
      expect.objectContaining({
        method: "GET",
        url: "https://api.example.com/users/1",
        status: 200,
      }),
    ]);
  });

  it("builds the next page input without mutating the previous one", () => {
    expect(page).toEqual({
      query: { category: "books", page: 3, sort: "name" },
      params: { org: "a" },
    });
  });

  it("returns the Zod-parsed entity", () => {
    expect(user).toEqual({ id: "1", name: "Ada" });
  });

  it("loads the React hook exports without rendering them", () => {
    expect(hooks).toEqual({
      useResource: "function",
      useResourceQuery: "function",
      useResourceMutation: "function",
    });
  });

  it("points every catalog file at a real example", () => {
    expect(examples.length).toBeGreaterThan(0);
    for (const example of examples) {
      expect(example.file).toMatch(/^[a-z-]+\.ts$/);
      expect(existsSync(new URL(`../examples/${example.file}`, import.meta.url))).toBe(true);
    }
  });
});
