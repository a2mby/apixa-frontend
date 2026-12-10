export type ExampleEnvironment = "browser" | "node";

export interface ExampleMeta {
  id: string;
  title: string;
  description: string;
  category: string;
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
    file: "mock-pets.ts",
    environment: "browser",
    browser: true,
    related: "/docs/features/mocking/",
    expects: '[{ "id": "1", "name": "Rex" }] and 13 operations.',
  },
  {
    id: "custom-operation",
    title: "Custom read beside the built-ins",
    description:
      "getBySlug is not a built-in. Declaring it on the resource keeps the typed client and a mock handler.",
    category: "Operations",
    file: "custom-operation.ts",
    environment: "browser",
    browser: true,
    related: "/docs/features/custom-operations/",
    expects: "The post whose slug is hello-world.",
  },
  {
    id: "settings-layers",
    title: "Settings resolve at the resource",
    description:
      "Collection, API, then resource. inspectSettings reports that resource view. Operation fields are not in the snapshot.",
    category: "Settings",
    file: "settings-layers.ts",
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
    file: "traced-get.ts",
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
    file: "pagination-nav.ts",
    environment: "browser",
    browser: true,
    related: "/docs/features/pagination/",
    expects: "page 3, category books preserved.",
  },
  {
    id: "react-hooks",
    title: "React hooks are exported",
    description:
      "useResource, useResourceQuery, and useResourceMutation load from apixa/react. This file checks the exports. It does not render a component, and the playground cannot run it.",
    category: "React",
    file: "react-hooks.ts",
    environment: "node",
    browser: false,
    related: "/docs/getting-started/use-with-react/",
    expects: "All three hooks are functions.",
  },
  {
    id: "schema-entity",
    title: "Validate a mock entity with Zod",
    description:
      "apixa/validation accepts a Zod object as the resource entity schema. getById returns the parsed record.",
    category: "Validation",
    file: "schema-entity.ts",
    environment: "node",
    browser: false,
    related: "/docs/features/schemas/",
    expects: '{ "id": "1", "name": "Ada" }',
  },
];
