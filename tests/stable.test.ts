import { describe, expect, it } from "vitest";
import { operations, result } from "../examples/stable/mock-pets";

describe("apixa@2.0.0", () => {
  it("reads an inline mock and still exposes the removed v3 built-ins", () => {
    expect(result).toEqual([{ id: "1", name: "Rex" }]);
    expect(operations).toEqual(
      [
        "count",
        "create",
        "createMany",
        "delete",
        "deleteMany",
        "exists",
        "findFirst",
        "getAll",
        "getBy",
        "getById",
        "getBySlug",
        "getMany",
        "patch",
        "search",
        "update",
        "upsert",
      ].sort(),
    );
  });
});
