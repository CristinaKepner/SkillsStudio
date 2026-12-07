/** Relative mouse input is limited to the editor's own top-level document. */
export function allowViewportPointerLock(request: {
  permission: string;
  mainWindow: boolean;
  mainFrame: boolean;
  requestingUrl?: string;
  contentsUrl: string;
  editorUrl: string;
}): boolean {
  if (request.permission !== "pointerLock" || !request.mainWindow || !request.mainFrame || !request.requestingUrl)
    return false;
  try {
    const documentUrl = (value: string) => {
      const url = new URL(value);
      url.hash = "";
      return url.href;
    };
    const editor = documentUrl(request.editorUrl);
    return documentUrl(request.requestingUrl) === editor && documentUrl(request.contentsUrl) === editor;
  } catch {
    return false;
  }
}

/** Microphone only, from the editor itself; cameras, subframes and detached windows stay denied. */
export function allowStageMicrophone(request: Parameters<typeof allowViewportPointerLock>[0] & { mediaTypes?: string[] }): boolean {
  return request.permission === "media" && !!request.mediaTypes?.length &&
    request.mediaTypes.every(type => type === "audio") &&
    allowViewportPointerLock({ ...request, permission: "pointerLock" });
}
