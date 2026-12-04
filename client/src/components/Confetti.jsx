import { useEffect } from 'react';
import confetti from 'canvas-confetti';

export default function Confetti({ active }) {
  useEffect(() => {
    if (!active) return;

    const duration = 2 * 1000;
    const animationEnd = Date.now() + duration;
    const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 50 };

    const randomInRange = (min, max) => Math.random() * (max - min) + min;

    const interval = setInterval(() => {
      const timeLeft = animationEnd - Date.now();

      if (timeLeft <= 0) {
        clearInterval(interval);
        return;
      }

      const particleCount = 50 * (timeLeft / duration);

      confetti(Object.assign({}, defaults, {
        particleCount,
        origin: { x: 0.1, y: Math.random() - 0.2 },
        colors: ['#0f6b3c', '#c0392b', '#d4af37'],
      }));
      confetti(Object.assign({}, defaults, {
        particleCount,
        origin: { x: 0.9, y: Math.random() - 0.2 },
        colors: ['#0f6b3c', '#c0392b', '#d4af37'],
      }));
    }, 250);

    return () => clearInterval(interval);
  }, [active]);

  return null;
}
