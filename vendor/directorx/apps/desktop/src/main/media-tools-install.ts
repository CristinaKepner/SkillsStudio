// The Windows installer runs this entry with the packaged Electron binary as Node.
import { ensureMediaTools } from "./media-tool-setup";
import { downloadMediaTools } from "./media-tool-download";

ensureMediaTools({ provision: downloadMediaTools }).then(({ provisioned }) => {
  console.log(provisioned ? "Installed video tools." : "Compatible video tools already available.");
}).catch((error: unknown) => {
  console.error("Could not prepare video tools:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
