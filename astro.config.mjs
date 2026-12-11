import react from "@astrojs/react";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import sidebar from "./src/generated/sidebar.json" with { type: "json" };
import { rehypeExternalLinks } from "./src/rehype-external.mjs";

const site = process.env.APIXA_SITE_URL || "https://apixa-frontend.abdalrahmanyounes06.workers.dev";

export default defineConfig({
  site,
  trailingSlash: "always",
  markdown: {
    rehypePlugins: [rehypeExternalLinks],
  },
  integrations: [
    react(),
    starlight({
      title: "Apixa",
      disable404Route: true,
      description: "Define your API once. Use it everywhere.",
      customCss: ["./src/styles/starlight.css"],
      components: {
        Header: "./src/components/starlight/Header.astro",
      },
      sidebar,
      social: [
        { icon: "github", label: "GitHub", href: "https://github.com/a2mby/apixa" },
        { icon: "npm", label: "npm", href: "https://www.npmjs.com/package/apixa" },
      ],
      lastUpdated: false,
      pagination: true,
      credits: false,
      head: [
        {
          tag: "meta",
          attrs: { property: "og:image", content: new URL("/og.png", site).href },
        },
        {
          tag: "meta",
          attrs: { name: "twitter:card", content: "summary_large_image" },
        },
      ],
    }),
  ],
});
