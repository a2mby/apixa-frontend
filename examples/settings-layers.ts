import { defineApis, inspectSettings } from "apixa";

const apis = defineApis(
  {
    main: {
      baseURL: "https://api.example.com",
      settings: { request: { timeout: 4000 } },
      resources: {
        users: {
          path: "/users",
          settings: { request: { timeout: 1500 } },
        },
      },
    },
  },
  { settings: { request: { timeout: 9000 } } },
);

export const result = inspectSettings(apis.main.users);
