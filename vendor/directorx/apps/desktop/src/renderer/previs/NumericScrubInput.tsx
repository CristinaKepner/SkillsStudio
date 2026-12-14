import { forwardRef, useEffect, useImperativeHandle, useRef, type InputHTMLAttributes } from "react";
import { attachNumericScrub } from "./numeric-scrub";
import "./numeric-scrub.css";

export interface NumericScrubInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max" | "step"> {
  value: string;
  min?: number; max?: number; step?: number | "any";
  /** Value delta per horizontal pixel; defaults to step, or 1. Shift uses one tenth. */
  scrubStep?: number;
  onChange(value: string): void;
  onScrubStart?(): void;
  onScrubEnd?(cancelled: boolean, value: string): void;
  onHistoryRequest?(direction: "undo" | "redo"): boolean;
}

/** Keeps native click/keyboard editing; horizontal drags preview without repeated persistence. */
export const NumericScrubInput = forwardRef<HTMLInputElement, NumericScrubInputProps>(function NumericScrubInput(props, ref) {
  const input = useRef<HTMLInputElement>(null), current = useRef(props); current.current = props;
  const scrub = useRef<ReturnType<typeof attachNumericScrub> | null>(null);
  useImperativeHandle(ref, () => input.current!, []);
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    const controller = attachNumericScrub(element, {
      options: () => current.current,
      change: value => current.current.onChange(value),
      start: () => current.current.onScrubStart?.(),
      end: (cancelled, value) => current.current.onScrubEnd?.(cancelled, value),
    });
    scrub.current = controller;
    const history = (event: Event) => {
      const direction = (event as CustomEvent<{ direction?: string }>).detail?.direction;
      if (direction !== "undo" && direction !== "redo") return;
      if (controller.cancel() || current.current.onHistoryRequest?.(direction)) event.preventDefault();
    };
    element.addEventListener("stage:numeric-history", history);
    return () => { element.removeEventListener("stage:numeric-history", history); controller.dispose(); scrub.current = null; };
  }, []);
  useEffect(() => { if (props.disabled || props.readOnly) scrub.current?.cancel(); }, [props.disabled, props.readOnly]);
  const { value, onChange, scrubStep: _scrubStep, onScrubStart: _onStart, onScrubEnd: _onEnd, onHistoryRequest: _onHistory,
    className, type = "number", ...nativeProps } = props;
  return <input {...nativeProps} ref={input} type={type} value={value} onChange={event => onChange(event.target.value)}
    className={`stage-numeric-scrub${className ? ` ${className}` : ""}`} data-stage-history="true" />;
});
