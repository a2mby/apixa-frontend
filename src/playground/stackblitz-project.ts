export interface StackBlitzProject {
  title: string;
  description: string;
  template: "node";
  files: Record<string, string>;
}

/** A Node project that installs the published Stable package. Next is not on npm. */
export function stableStackBlitzProject(exampleSource: string): StackBlitzProject {
  return {
    title: "Apixa 2.0.0 example",
    description: "Published apixa@2.0.0. StackBlitz installs that version from npm.",
    template: "node",
    files: {
      "package.json": `${JSON.stringify(
        {
          name: "apixa-example",
          private: true,
          type: "module",
          scripts: { start: "tsx index.ts" },
          dependencies: { apixa: "2.0.0", tsx: "^4.20.5" },
        },
        null,
        2,
      )}\n`,
      "index.ts": `${exampleSource.trim()}\nconsole.log(JSON.stringify({ result, operations }, null, 2));\n`,
    },
  };
}
