import { dialog, type BrowserWindow } from "electron";
import type { StageMediaPick } from "@dx/contracts";

const extensions = {
  image: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "heic"],
  audio: ["wav", "mp3", "m4a", "ogg", "flac"],
  video: ["mp4", "mov", "webm"],
  text: ["txt"],
};
const labels = { image: "图片 / Image", audio: "音频 / Audio", video: "视频 / Video", text: "对白文本 / Dialogue text" };

export async function selectStageMediaFile(window: BrowserWindow, kind: StageMediaPick["kind"]): Promise<string | undefined> {
  const result = await dialog.showOpenDialog(window, {
    title: "选择分享给导演的文件 / Choose a file for the Director",
    properties: ["openFile"], filters: [{ name: labels[kind], extensions: extensions[kind] }],
  });
  return result.canceled ? undefined : result.filePaths[0];
}
