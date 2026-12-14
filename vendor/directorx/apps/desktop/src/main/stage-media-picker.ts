import { dialog, type BrowserWindow } from "electron";
import type { StageMediaPick } from "@dx/contracts";

const extensions = {
  image: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "heic"],
  audio: ["wav", "mp3", "m4a", "ogg", "flac"],
  video: ["mp4", "mov", "webm"],
  text: ["txt"],
};
const labels = { image: "图片 / Image", audio: "音频 / Audio", video: "视频 / Video", text: "对白文本 / Dialogue text" };

/** defaultPath: a folder the host prepared for this experiment (e.g. a replicated case's reference clip). */
export async function selectStageMediaFile(window: BrowserWindow, kind: StageMediaPick["kind"], defaultPath?: string): Promise<string | undefined> {
  const result = await dialog.showOpenDialog(window, {
    title: "选择分享给导演的文件 / Choose a file for the Director",
    properties: ["openFile"], filters: [{ name: labels[kind], extensions: extensions[kind] }],
    ...(defaultPath ? { defaultPath } : {}),
  });
  return result.canceled ? undefined : result.filePaths[0];
}
