// The pipeline's media client: the app's createMoss() with keys from SSLAB_MOSS_KEY_FILES.
import { createMoss, firstJson } from '../../src/main/media/moss.mjs';
import { MOSS_BASE, mossKeys } from './config.mjs';

let m = null;
const moss = () => (m ||= createMoss({ base: MOSS_BASE, keys: mossKeys(), session: process.env.SSLAB_MOSS_SESSION }));

export { firstJson };
export const chatJSON = (o) => moss().chatJSON({ model: 'gemini-3.8-flash', ...o });
export const generateImage = (o) => moss().generateImage(o);
export const submitVideo = (o) => moss().submitVideo(o);
export const pollVideo = (id, o) => moss().pollVideo(id, o);
export const downloadVideo = (id, f) => moss().downloadVideo(id, f);
export const generateVideo = (o) => moss().generateVideo(o);
export const availableModels = () => moss().availableModels();
export const keyFor = (model) => moss().keyFor(model);
