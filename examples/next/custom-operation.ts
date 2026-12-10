import { defineApi } from "apixa";

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    posts: {
      path: "/posts",
      mock: [{ id: "1", title: "Hello", slug: "hello-world" }],
      operations: {
        getBySlug: {
          method: "GET",
          path: "/slug/:slug",
          mock: ({ store, params }) => {
            const slug = params.slug;
            const value = typeof slug === "number" ? String(slug) : slug;
            return store.list({ slug: value })[0] ?? null;
          },
        },
      },
    },
  },
});

export const result = await api.posts.getBySlug({ params: { slug: "hello-world" } });
