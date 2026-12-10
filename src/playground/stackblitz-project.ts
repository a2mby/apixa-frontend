import { release } from "../release";

export interface StackBlitzProject {
  title: string;
  description: string;
  template: "node";
  files: Record<string, string>;
}

/** Optional peers that `apixa` documents for the entries an example imports. */
function peerDependencies(exampleSource: string): Record<string, string> {
  const peers: Record<string, string> = {};
  if (exampleSource.includes('"apixa/validation"')) peers.zod = "^4.0.0";
  if (exampleSource.includes('"apixa/react')) {
    peers.react = "^19.0.0";
    peers["@tanstack/react-query"] = "^5.90.1";
  }
  return peers;
}

/** A Node project that installs the pinned published release from npm. */
export function stackBlitzProject(exampleSource: string): StackBlitzProject {
  return {
    title: `Apixa ${release.version} example`,
    description: `Published ${release.spec}. StackBlitz installs that version from npm.`,
    template: "node",
    files: {
      "package.json": `${JSON.stringify(
        {
          name: "apixa-example",
          private: true,
          type: "module",
          scripts: { start: "tsx index.ts" },
          dependencies: {
            [release.package]: release.version,
            ...peerDependencies(exampleSource),
            tsx: "^4.20.5",
          },
        },
        null,
        2,
      )}\n`,
      "example.ts": `${exampleSource.trim()}\n`,
      "index.ts": `import * as example from "./example.ts";\n\nconsole.log(JSON.stringify(example, null, 2));\n`,
    },
  };
}
