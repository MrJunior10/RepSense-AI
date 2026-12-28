import { type RefObject, useEffect, useState } from "react";

export function limitedMotion() {
  return (
    typeof matchMedia !== "function" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4)
  );
}
export function useMotion(ref: RefObject<Element | null>) {
  const [visible, setVisible] = useState(false);
  const [limited, setLimited] = useState(limitedMotion);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof matchMedia !== "function" || typeof IntersectionObserver !== "function")
      return;
    let inView = false;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    function sync() {
      setVisible(inView && !document.hidden);
      setLimited(limitedMotion());
    }
    const io = new IntersectionObserver(([item]) => {
      inView = !!item?.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    media.addEventListener("change", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      media.removeEventListener("change", sync);
    };
  }, [ref]);
  return { visible, limited, animate: visible && !limited };
}
