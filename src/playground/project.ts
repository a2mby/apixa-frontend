import { release } from "../release";

export interface ExampleProject {
  /** Folder and archive name, for example `apixa-mock-pets`. */
  name: string;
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

/** A Node project that installs the pinned published release from npm and prints the example's exports. */
export function exampleProject(exampleSource: string, id = "example"): ExampleProject {
  const name = `apixa-${id.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}`;
  return {
    name,
    files: {
      "package.json": `${JSON.stringify(
        {
          name,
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
      // Lets editors accept `./example.ts` and top-level await.
      "tsconfig.json": `${JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            module: "NodeNext",
            moduleResolution: "NodeNext",
            allowImportingTsExtensions: true,
            noEmit: true,
            strict: true,
            skipLibCheck: true,
          },
        },
        null,
        2,
      )}\n`,
      "example.ts": `${exampleSource.trim()}\n`,
      "index.ts": `import * as example from "./example.ts";\n\nconsole.log(JSON.stringify(example, null, 2));\n`,
      "README.md": `# ${name}\n\nAn Apixa playground example. It installs \`${release.spec}\` from npm.\n\n\`\`\`sh\nnpm install\nnpm start\n\`\`\`\n\nEdit \`example.ts\`. \`npm start\` prints its exports.\n`,
    },
  };
}
