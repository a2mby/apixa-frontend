import { describe, expect, it } from "vitest";
import { examples } from "../examples/catalog";
import { result as custom } from "../examples/next/custom-operation";
import { result as pets } from "../examples/next/mock-pets";
import { result as page } from "../examples/next/pagination-nav";
import { result as hooks } from "../examples/next/react-hooks";
import { result as user } from "../examples/next/schema-entity";
import { result as settings } from "../examples/next/settings-layers";
import { result as tracedUser, trace } from "../examples/next/traced-get";

describe("next examples", () => {
  it("reads an inline mock without a network call", () => {
    expect(pets).toEqual([{ id: "1", name: "Rex" }]);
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
      expect(example.file).toMatch(/^(next|stable)\//);
      expect(example.apixaVersion).toMatch(/2\.0\.0|3\.0\.0-rc\.1/);
    }
  });
});
