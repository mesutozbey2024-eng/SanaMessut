import { useEffect, useRef } from 'react';
import { pushBackLayer } from '@/lib/modalStack';

// Açık olan satır içi paneli/akordiyonu sistem geri tuşu yığınına kaydeder.
// active true olunca kayıt açılır, false olunca veya bileşen kapanınca silinir.
export function useBackLayer(active: boolean, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!active) return;
    return pushBackLayer(() => closeRef.current());
  }, [active]);
}
