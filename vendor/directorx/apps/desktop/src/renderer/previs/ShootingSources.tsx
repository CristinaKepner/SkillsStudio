import type { SceneDocument } from "@dx/previs";
import type { TakeLocation } from "./ProductionLibrary";

interface Props {
  scenes: SceneDocument[];
  query: string;
  jump(location: TakeLocation): void;
  tr(zh: string, en: string): string;
}
/** Published takes stay immutable; these entries always resolve the current editable cameras and cuts. */
export function ShootingSources({ scenes, query, jump, tr }: Props) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...words: string[]) => {
    const text = words.join(" ").toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  };
  const movement: Record<string, string> = {
    fixed: tr("固定", "Fixed"),
    dolly: tr("推拉", "Dolly"),
    truck: tr("横移", "Truck"),
    orbit: tr("环绕", "Orbit"),
    keyframes: tr("关键帧", "Keyframes"),
  };
  return (
    <>
      {scenes.map((scene) => {
        const cameraName = (id: string) =>
          scene.cameras.find((camera) => camera.id === id)?.name ?? tr("机位已移除", "Camera removed");
        const cameras = scene.cameras.filter((c) =>
          matches(scene.name, c.name, c.motion.type, movement[c.motion.type] ?? ""),
        );
        const shots = scene.shots.filter((s) => matches(scene.name, s.name, cameraName(s.cameraId)));
        const editions = (scene.multicamEditions ?? []).filter((e) =>
          matches(scene.name, e.name, e.style, ...e.segments.map((s) => cameraName(s.cameraId))),
        );
        if (!cameras.length && !shots.length && !editions.length) return null;
        return (
          <section key={scene.sceneId} className="stage-shooting-sources">
            <h4>{scene.name}</h4>
            {cameras.length > 0 && (
              <details open>
                <summary>
                  {tr("机位", "Cameras")} ({cameras.length})
                </summary>
                {cameras.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => jump({ sceneId: scene.sceneId, cameraId: c.id, timeUs: c.motion.startUs })}
                  >
                    {c.name} · {movement[c.motion.type]}
                  </button>
                ))}
              </details>
            )}
            {shots.length > 0 && (
              <details open>
                <summary>
                  {tr("镜头与手持拍摄", "Shots and handheld recordings")} ({shots.length})
                </summary>
                {shots.map((s) => (
                  <button
                    key={s.id}
                    onClick={() =>
                      jump({ sceneId: scene.sceneId, shotId: s.id, cameraId: s.cameraId, timeUs: s.inUs })
                    }
                  >
                    {s.name} · {(s.inUs / 1e6).toFixed(2)}–{(s.outUs / 1e6).toFixed(2)} s
                  </button>
                ))}
              </details>
            )}
            {editions.map((edition) => (
              <details key={edition.id}>
                <summary>
                  {edition.name} · {tr("剪辑版", "Cut")}
                </summary>
                {edition.segments.map((s) => (
                  <button
                    key={s.startUs}
                    disabled={!scene.cameras.some((c) => c.id === s.cameraId)}
                    onClick={() => jump({ sceneId: scene.sceneId, cameraId: s.cameraId, timeUs: s.startUs })}
                  >
                    {(s.startUs / 1e6).toFixed(2)} s · {cameraName(s.cameraId)}
                  </button>
                ))}
              </details>
            ))}
          </section>
        );
      })}
    </>
  );
}
