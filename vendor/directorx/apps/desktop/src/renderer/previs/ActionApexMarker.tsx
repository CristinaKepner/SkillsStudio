import { actionApexTitle, type actionApexMarker } from "./action-apex-marker";
import "./action-apex-marker.css";

/** Non-interactive: the clip retains drag, resize and selection ownership. */
export function ActionApexMarker({ marker, language }: {
  marker: ReturnType<typeof actionApexMarker>; language: string;
}) {
  return marker && <span className="stage-bound-apex-marker" aria-hidden="true"
    data-bound-apex-word={marker.wordId} data-bound-apex-time={marker.timeUs}
    style={{ left: `${marker.position * 100}%` }} title={actionApexTitle(marker, language)} />;
}
