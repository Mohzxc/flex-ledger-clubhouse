import { useEffect, useRef } from "react";

export const IDLE_MINUTES = 30;

/** Calls onIdle after the given minutes with no keyboard, pointer or scroll activity. */
export function useIdleSignOut(onIdle: () => void, minutes: number = IDLE_MINUTES): void {
  const callback = useRef(onIdle);
  callback.current = onIdle;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => callback.current(), minutes * 60_000);
    };
    const events = ["pointerdown", "keydown", "scroll", "mousemove"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [minutes]);
}
