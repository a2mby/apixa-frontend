import { release } from "../release";
import { stackBlitzProject } from "../playground/stackblitz-project";

interface Props {
  code: string;
}

export default function StackBlitzButton({ code }: Props) {
  async function open() {
    const sdk = await import("@stackblitz/sdk");
    const project = stackBlitzProject(code);
    await sdk.default.openProject(
      {
        title: project.title,
        description: project.description,
        template: project.template,
        files: project.files,
      },
      { openFile: "index.ts" },
    );
  }

  return (
    <button className="button-secondary" type="button" onClick={open}>
      Open the {release.version} project in StackBlitz
    </button>
  );
}
