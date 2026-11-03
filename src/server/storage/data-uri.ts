// A stored picture (logo, photo, signature) as a data: URL, for PDFs: the PDF browser is not
// allowed to fetch anything, so pictures go inside the HTML. Missing file → null.
import "server-only";
import { contentTypeFor, getFileStore } from "./index";

export async function fileDataUri(key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  const body = await getFileStore().get(key).catch(() => null);
  return body ? `data:${contentTypeFor(key)};base64,${body.toString("base64")}` : null;
}
