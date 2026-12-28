/**
 * Frees what a component made (geometry, textures, batches) once it is really gone. While
 * developing, React takes every new component away and puts it back once to test it; freeing
 * at once would leave it drawing something already freed, so it waits a moment to be sure.
 */
import { useEffect, useRef } from "react";

export function useDispose(free: () => void) {
  const last = useRef(free);
  const timer = useRef(0);
  useEffect(() => {
    last.current = free;
  });
  useEffect(() => {
    window.clearTimeout(timer.current);
    return () => {
      timer.current = window.setTimeout(() => last.current(), 0);
    };
  }, []);
}
