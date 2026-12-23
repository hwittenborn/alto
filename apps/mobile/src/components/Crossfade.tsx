import { Box } from '@expo/ui/jetpack-compose';
import { alpha } from '@expo/ui/jetpack-compose/modifiers';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { animate } from '../animate';

const FADE_MS = 300;

interface Layer {
  id: string;
  children: ReactNode;
}

/** Fades from what it showed to `children` whenever `id` changes. Both take up the same place. */
export function Crossfade({ id, children }: Layer) {
  const [current, setCurrent] = useState(id);
  const [leaving, setLeaving] = useState<Layer | null>(null);
  const [shown, setShown] = useState(1);
  // What was last drawn, to fade out from.
  const drawn = useRef(children);

  if (id !== current) {
    setCurrent(id);
    setLeaving({ id: current, children: drawn.current });
    // Back to what was still leaving: turn around instead of starting over, which would flicker.
    setShown(leaving?.id === id ? 1 - shown : 0);
  }
  useEffect(() => {
    drawn.current = children;
  });
  useEffect(() => {
    if (!leaving) return;
    return animate(FADE_MS * (1 - shown), (t) => {
      setShown(shown + (1 - shown) * t);
      if (t === 1) setLeaving(null);
    });
    // Only where it starts from: `shown` changes with every step.
  }, [leaving]);

  // Keyed, so what's leaving is still the same bar or text, not a new copy.
  return (
    <Box contentAlignment="centerStart">
      {leaving && (
        <Box key={leaving.id} modifiers={[alpha(1 - shown)]}>
          {leaving.children}
        </Box>
      )}
      <Box key={id} modifiers={[alpha(shown)]}>
        {children}
      </Box>
    </Box>
  );
}
