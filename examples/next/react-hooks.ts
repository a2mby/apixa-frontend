import { useResource, useResourceMutation, useResourceQuery } from "apixa/react";

/** Export check only. Rendering these hooks needs React and TanStack Query in an app. */
export const result = {
  useResource: typeof useResource,
  useResourceQuery: typeof useResourceQuery,
  useResourceMutation: typeof useResourceMutation,
};
