import type { WebGLRenderer } from "three";

/** Report the actual canvas adapter, not merely the requested preference or installed devices. */
export function reportGraphicsAdapter(renderer: WebGLRenderer, usage: "stage" | "program"): void {
  try {
    const gl = renderer.getContext();
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    console.info("[previs-gpu] " + JSON.stringify({
      usage,
      powerPreference: gl.getContextAttributes()?.powerPreference ?? "unknown",
      vendor: gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
      renderer: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    }));
  } catch {
    // Optional driver diagnostics must never prevent editing or export.
  }
}
