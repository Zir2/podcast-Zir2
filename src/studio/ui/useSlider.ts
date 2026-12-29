import { RefObject, useLayoutEffect, useState } from 'react';

interface Box { x: number; y: number; width: number; height: number }

/**
 * Lage des markierten Eintrags in einem Behälter (dieser braucht `relative`), damit
 * eine Markierung dorthin gleiten kann. `moving` ist erst nach der ersten Messung
 * wahr, sonst flöge die Markierung beim Laden aus der Ecke herein.
 */
export function useSlider(container: RefObject<HTMLElement>, selector: string) {
  const [slider, setSlider] = useState<{ box: Box | null; moving: boolean }>({ box: null, moving: false });

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>(selector);
      setSlider(prev => {
        const box = el ? { x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : null;
        const same = JSON.stringify(box) === JSON.stringify(prev.box);
        return same ? prev : { box, moving: prev.box !== null };
      });
    };
    measure();
    const dom = new MutationObserver(measure);
    dom.observe(root, { subtree: true, childList: true, characterData: true, attributeFilter: ['aria-current', 'aria-pressed'] });
    const size = new ResizeObserver(measure);
    size.observe(root);
    return () => { dom.disconnect(); size.disconnect(); };
  }, [container, selector]);

  return slider;
}
