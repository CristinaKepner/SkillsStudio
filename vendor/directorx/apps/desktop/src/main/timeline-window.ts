/** Only the parent-owned, same-document timeline portal may create a child renderer. */
export function isTimelineWindowRequest(url: string, frameName: string): boolean {
  return url === "about:blank" && frameName === "moss-stage-timeline";
}
