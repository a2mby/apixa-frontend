export type ExampleChannel = "next" | "stable";
export type ExampleEnvironment = "browser" | "node";

export interface ExampleMeta {
  id: string;
  title: string;
  description: string;
  category: string;
  channel: ExampleChannel;
  /** Package version this file is written against. */
  apixaVersion: string;
  file: string;
  environment: ExampleEnvironment;
  /** When false, the browser runner must not offer this file. */
  browser: boolean;
  related: string;
  expects: string;
}

export const examples: ExampleMeta[] = [
  {
    id: "mock-pets",
    title: "Mock a resource inline",
    description:
      "An inline mock array is copied when the client is built. getAll reads those records and does not call the network.",
    category: "Mocking",
    channel: "next",
    apixaVersion: "3.0.0-rc.1",
    file: "next/mock-pets.ts",
    environment: "browser",
    browser: true,
    related: "/docs/next/features/mocking/",
    expects: '[{ "id": "1", "name": "Rex" }]',
  },
  {
    id: "custom-operation",
    title: "Custom read beside the built-ins",
    description:
      "getBySlug is not a v3 built-in. Declaring it on the resource keeps the typed client and a mock handler.",
    category: "Operations",
    channel: "next",
    apixaVersion: "3.0.0-rc.1",
    file: "next/custom-operation.ts",
    environment: "browser",
    browser: true,
    related: "/docs/next/features/custom-operations/",
    expects: "The post whose slug is hello-world.",
  },
  {
    id: "settings-layers",
    title: "Settings resolve at the resource",
    description:
      "Collection, API, then resource. inspectSettings reports that resource view. Operation fields are not in the snapshot.",
    category: "Settings",
    channel: "next",
    apixaVersion: "3.0.0-rc.1",
    file: "next/settings-layers.ts",
    environment: "browser",
    browser: true,
    related: "/architecture/#settings",
    expects: "timeout.total is 1500.",
  },
  {
    id: "traced-get",
    title: "See the request a transport receives",
    description:
      "A custom transport records the method and URL and returns JSON. Nothing is sent to api.example.com.",
    category: "Requests",
    channel: "next",
    apixaVersion: "3.0.0-rc.1",
    file: "next/traced-get.ts",
    environment: "browser",
    browser: true,
    related: "/architecture/#lifecycle",
    expects: "GET https://api.example.com/users/1",
  },
  {
    id: "pagination-nav",
    title: "Build the next page input",
    description:
      "nextPageInput is pure. It keeps the caller's filters and increments page. It does not send a request.",
    category: "Pagination",
    channel: "next",
    apixaVersion: "3.0.0-rc.1",
    file: "next/pagination-nav.ts",
    environment: "browser",
    browser: true,
    related: "/docs/next/features/pagination/",
    expects: "page 3, category books preserved.",
  },
  {
    id: "react-hooks",
    title: "React hooks are exported",
    description:
      "useResource, useResourceQuery, and useResourceMutation load from apixa/react. This file checks the exports. It does not render a component, and the playground cannot run it.",
    category: "React",
    channel: "next",
    apixaVersion: "3.0.0-rc.1",
    file: "next/react-hooks.ts",
    environment: "node",
    browser: false,
    related: "/docs/next/getting-started/use-with-react/",
    expects: "All three hooks are functions.",
  },
  {
    id: "schema-entity",
    title: "Validate a mock entity with Zod",
    description:
      "apixa/validation accepts a Zod object as the resource entity schema. getById returns the parsed record.",
    category: "Validation",
    channel: "next",
    apixaVersion: "3.0.0-rc.1",
    file: "next/schema-entity.ts",
    environment: "node",
    browser: false,
    related: "/docs/next/features/schemas/",
    expects: '{ "id": "1", "name": "Ada" }',
  },
  {
    id: "stable-mock-pets",
    title: "Stable inline mock",
    description:
      "The same inline mock shape on apixa@2.0.0. That version still generates 16 built-ins, including getBySlug, search, and upsert.",
    category: "Mocking",
    channel: "stable",
    apixaVersion: "2.0.0",
    file: "stable/mock-pets.ts",
    environment: "browser",
    browser: true,
    related: "/docs/guide/",
    expects: '[{ "id": "1", "name": "Rex" }] and 16 operations.',
  },
];
