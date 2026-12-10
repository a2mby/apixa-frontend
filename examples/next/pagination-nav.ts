import { nextPageInput } from "apixa";

const input = Object.freeze({
  query: Object.freeze({ category: "books", page: 2, sort: "name" }),
  params: { org: "a" },
});

export const result = nextPageInput(
  "page",
  { data: [{ id: "1" }, { id: "2" }], page: 2, pageSize: 2, total: 7 },
  input,
);
