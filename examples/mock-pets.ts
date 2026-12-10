import { defineApi } from "apixa";

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    pets: { path: "/pets", mock: [{ id: "1", name: "Rex" }] },
  },
});

export const result = await api.pets.getAll();

/** The operations generated for one resource path. */
export const operations = Object.keys(api.pets).sort();
