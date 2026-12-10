import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defineApi } from "apixa";
import { release } from "../src/release";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

/** The thirteen generated calls, in the order the homepage lists them. */
const calls: Array<[string, (users: Users) => Promise<unknown>]> = [
  ["getAll", (users) => users.getAll()],
  ["getById", (users) => users.getById("1")],
  ["create", (users) => users.create({ name: "Ada" })],
  ["update", (users) => users.update("1", { name: "Ada" })],
  ["patch", (users) => users.patch("1", { name: "Ada" })],
  ["delete", (users) => users.delete("1")],
  ["count", (users) => users.count()],
  ["createMany", (users) => users.createMany([{ name: "Ada" }])],
  ["deleteMany", (users) => users.deleteMany(["1"])],
  ["getMany", (users) => users.getMany(["1"])],
  ["exists", (users) => users.exists("1")],
  ["findFirst", (users) => users.findFirst()],
  ["getBy", (users) => users.getBy("name", "Ada")],
];

type Users = {
  getAll: () => Promise<unknown>;
  getById: (id: string) => Promise<unknown>;
  create: (body: unknown) => Promise<unknown>;
  update: (id: string, body: unknown) => Promise<unknown>;
  patch: (id: string, body: unknown) => Promise<unknown>;
  delete: (id: string) => Promise<unknown>;
  count: () => Promise<unknown>;
  createMany: (bodies: unknown[]) => Promise<unknown>;
  deleteMany: (ids: string[]) => Promise<unknown>;
  getMany: (ids: string[]) => Promise<unknown>;
  exists: (id: string) => Promise<unknown>;
  findFirst: () => Promise<unknown>;
  getBy: (field: string, value: string) => Promise<unknown>;
};

/** Rows are [call, result, method, path, note?]; the route reads "GET /users, same path as getAll". */
function homepageOperations(source: string) {
  const block = source.match(/const operations(?::[^=]*)? = \[([\s\S]*?)\n\];/);
  if (!block) throw new Error("homepage operations list is missing");
  return [
    ...block[1].matchAll(/\["([^"]+)", "([^"]+)", "([A-Z]+)", "([^"]+)"(?:, "([^"]+)")?\]/g),
  ].map((match) => ({
    call: match[1],
    name: match[1].replace(/\(.*$/, ""),
    route: `${match[3]} ${match[4]}${match[5] ? `, ${match[5]}` : ""}`,
  }));
}

/** Path the homepage prints: drop the "same path as …" note and keep :id. */
function listedPath(route: string) {
  const [method, pathAndNote] = route.split(" ");
  const pathname = pathAndNote.split(",")[0];
  return { method, pathname };
}

describe("homepage operations", () => {
  it("lists the thirteen calls the installed client sends", async () => {
    let current: { method: string; pathname: string } | undefined;
    const recorded = new Map<string, { method: string; pathname: string }>();
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport: {
        async request(input) {
          const url = new URL(input.url);
          current = {
            method: input.method,
            pathname: url.pathname.replace(/\/1$/, "/:id"),
          };
          const count = url.pathname.endsWith("/count");
          const list = input.method === "GET" && !/\/users\/[^/]+$/.test(url.pathname) && !count;
          const body =
            input.method === "DELETE" ? null : count ? 1 : list ? [{ id: "1" }] : { id: "1" };
          return {
            status: input.method === "DELETE" ? 204 : 200,
            headers: new Headers({ "content-type": "application/json" }),
            body,
            raw: new Response(JSON.stringify(body), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          };
        },
      },
      resources: { users: { path: "/users" } },
    });
    const users = api.users as Users;
    for (const [name, run] of calls) {
      current = undefined;
      try {
        await run(users);
      } catch {
        // Shape checks run after the transport. The recorded request is what the page claims.
      }
      expect(current, name).toBeDefined();
      recorded.set(name, current!);
    }

    const source = read("src/pages/index.astro");
    const listed = homepageOperations(source);
    expect(listed.map((row) => row.name)).toEqual(calls.map(([name]) => name));
    expect(source.replace(/\s+/g, " ")).toContain(
      "A matching path does not mean the backend implements that route.",
    );

    for (const row of listed) {
      expect(recorded.get(row.name), row.call).toEqual(listedPath(row.route));
    }

    const byName = new Map(listed.map((row) => [row.name, listedPath(row.route).pathname]));
    for (const name of ["getMany", "findFirst", "getBy"]) {
      expect(listed.find((row) => row.name === name)?.route).toContain("same path as getAll");
      expect(byName.get(name)).toBe(byName.get("getAll"));
    }
    expect(listed.find((row) => row.name === "exists")?.route).toContain("same path as getById");
    expect(byName.get("exists")).toBe(byName.get("getById"));
    expect(byName.get("count")).toBe("/users/count");
    expect(byName.get("createMany")).toBe("/users/bulk");
    expect(byName.get("deleteMany")).toBe("/users/bulk");
    expect(listedPath(listed.find((row) => row.name === "createMany")!.route).method).toBe("POST");
    expect(listedPath(listed.find((row) => row.name === "deleteMany")!.route).method).toBe("DELETE");
  });

  it("links optional official AI-assistant instructions", () => {
    const source = read("src/pages/index.astro");
    expect(source).toContain('href="/docs/assistants/"');
    expect(source).toContain("Optional official instructions for AI assistants.");
    expect(source).toContain('href="https://github.com/a2mby/apixa-skills"');
  });
});

describe("downloadable project pin", () => {
  it("takes the SDK version from the release helper", () => {
    const source = read("src/playground/project.ts");
    expect(source).toContain('from "../release"');
    expect(source).toMatch(/\[release\.package\]:\s*release\.version/);
    expect(source).not.toMatch(/(?<![\^~\d.\w-])\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?/);
    expect(release.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("keeps the playground free of third-party sandboxes", () => {
    const source = read("src/components/Playground.tsx");
    expect(source).not.toMatch(/stackblitz|sandpack|codesandbox/i);
  });
});
