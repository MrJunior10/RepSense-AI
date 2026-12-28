import { useLayoutEffect, useRef } from "react";
import { limitedMotion } from "../motion";

// The final value is always available to assistive technology. Only the
// decorative number changes during the short reveal.
export function Counter({ value }: { value: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const displayed = useRef(0);
  useLayoutEffect(() => {
    const target = el.current;
    if (!target) return;
    const from = displayed.current;
    let frame = 0;
    function set(n: number) {
      displayed.current = n;
      if (target) target.textContent = String(n);
    }
    if (
      limitedMotion() ||
      document.hidden ||
      from === value ||
      typeof IntersectionObserver !== "function"
    ) {
      set(value);
      return;
    }
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const finish = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      set(value);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) {
        finish();
        return;
      }
      const start = performance.now();
      function step(time: number) {
        const t = Math.min(1, Math.max(0, (time - start) / 540));
        const n = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
        if (n !== displayed.current) set(n);
        if (t < 1) frame = requestAnimationFrame(step);
        else finish();
      }
      frame = requestAnimationFrame(step);
    });
    set(from);
    observer.observe(target);
    document.addEventListener("visibilitychange", finish);
    media.addEventListener("change", finish);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", finish);
      media.removeEventListener("change", finish);
    };
  }, [value]);
  return (
    <>
      <span ref={el} aria-hidden="true" className="count-up">
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
