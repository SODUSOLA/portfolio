import { useEffect, useState } from "react";

/**
 * Keeps a component mounted for `duration` after it closes so a CSS exit
 * transition can play, and delays the "visible" flag by a frame on open so the
 * enter transition has a starting state to animate from.
 */
export function useMountTransition(open: boolean, duration = 160) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }

    setVisible(false);
    const timer = setTimeout(() => setMounted(false), duration);
    return () => clearTimeout(timer);
  }, [duration, open]);

  return { mounted, visible };
}
