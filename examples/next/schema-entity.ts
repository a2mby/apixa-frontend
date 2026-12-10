import { defineApi, z } from "apixa/validation";

const User = z.object({ id: z.string(), name: z.string() });

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      mock: [{ id: "1", name: "Ada" }],
      schema: { response: User },
    },
  },
});

export const result = await api.users.getById("1");
