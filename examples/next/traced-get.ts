import { defineApi } from "apixa";

const traces: Array<{
  method: string;
  url: string;
  headerNames: string[];
  body: unknown;
  status: number;
  responseBody: unknown;
}> = [];
const body = { id: "1", name: "Ada", email: "ada@example.com" };

const api = defineApi({
  baseURL: "https://api.example.com",
  transport: {
    async request(input) {
      traces.push({
        method: input.method,
        url: input.url,
        headerNames: [...input.headers.keys()],
        body: input.body ?? null,
        status: 200,
        responseBody: body,
      });
      return {
        status: 200,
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

export const result = await api.users.getById("1");
export const trace = traces;
