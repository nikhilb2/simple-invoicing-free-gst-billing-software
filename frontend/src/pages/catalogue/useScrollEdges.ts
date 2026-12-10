import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { scrollEdges } from './rowActionsMenu';

/**
 * Tracks whether a sideways scroller has more content past either edge.
 *
 * Overlay scrollbars (macOS, most phones) are invisible at rest, so a table
 * wider than its card gives no sign that it scrolls. The pinned columns draw
 * an edge from this instead.
 */
export default function useScrollEdges(ref: RefObject<HTMLElement>) {
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const next = scrollEdges(el);
      // Same values, same object: a scroll event per frame must not re-render.
      setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
    };
    update();

    el.addEventListener('scroll', update, { passive: true });
    // The table's width changes with its rows (a long name, a page of results)
    // as well as with the window, so watch the table too.
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      if (el.firstElementChild) observer.observe(el.firstElementChild);
      return () => {
        el.removeEventListener('scroll', update);
        observer.disconnect();
      };
    }
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [ref]);

  return edges;
}
