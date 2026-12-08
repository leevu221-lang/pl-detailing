import { useEffect, useState } from 'react';

/**
 * Detects whether a mobile virtual keyboard is open via VisualViewport API
 * so fixed bottom navigation never obstructs inputs or submit buttons.
 */
export function useKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const handleResize = () => {
      const heightDiff = window.innerHeight - vv.height;
      setKeyboardOpen(heightDiff > 140);
    };

    vv.addEventListener('resize', handleResize);
    return () => {
      vv.removeEventListener('resize', handleResize);
    };
  }, []);

  return keyboardOpen;
}
