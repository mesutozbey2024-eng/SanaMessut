import { useEffect, useRef } from 'react';
import { pushBackLayer } from '@/lib/modalStack';

// Aktif olduğu sürece sistem geri tuşu yığınına bir katman ekler; katman
// kapatıldığında (geri tuşu veya bileşen gizlendiğinde) kendiliğinden çıkar.
export function useBackLayer(active: boolean, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!active) return;
    return pushBackLayer(() => closeRef.current());
  }, [active]);
}
