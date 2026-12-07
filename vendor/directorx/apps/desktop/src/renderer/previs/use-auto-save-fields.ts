import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AutoSaveFields } from "./auto-save-fields";

export function useAutoSaveFields<T>(key: string, source: T, disabled: boolean, save: (value: T) => Promise<boolean>) {
  const latest = useRef({ save, disabled }); latest.current = { save, disabled };
  const [, refresh] = useState(0), live = useRef(true);
  const [fields] = useState(() => new AutoSaveFields(key, source, {
    save: value => latest.current.save(value), disabled: () => latest.current.disabled,
    change: () => { if (live.current) refresh(n => n + 1); },
  }));
  const signature = JSON.stringify(source);
  useLayoutEffect(() => { fields.sync(key, source); }, [key, signature]);
  useEffect(() => { live.current = true; fields.reopen(); return () => { live.current = false; fields.close(); }; }, [fields]);
  return { value: fields.value, busy: fields.busy, change: (value: T, immediate = false) => fields.update(value, immediate),
    flush: () => fields.flush(), pause: () => fields.pause() };
}
