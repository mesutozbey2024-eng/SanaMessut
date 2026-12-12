// Tek bir LIFO yığın: hem modal pencereler hem de satır içi paneller (akordiyon,
// arama kutusu, seçme modu vb.) buraya kaydedilir. Sistem geri tuşu en üstteki
// katmanı kapatır; kapalı katman sayfa geçmişini tüketmez.

interface StackEntry {
  id: symbol;
  close: () => void;
}

const layerStack: StackEntry[] = [];
let savedBodyOverflow = '';

function lockBodyScroll(): void {
  if (layerStack.length === 1) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
}

function unlockBodyScroll(): void {
  if (layerStack.length === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
}

export function openModal(close: () => void): symbol {
  const id = Symbol('modal');
  layerStack.push({ id, close });
  lockBodyScroll();
  return id;
}

export function closeModal(id: symbol): void {
  const index = layerStack.findIndex((entry) => entry.id === id);
  if (index === -1) return;
  layerStack.splice(index, 1);
  unlockBodyScroll();
}

export function isTopModal(id: symbol): boolean {
  return layerStack.length > 0 && layerStack[layerStack.length - 1].id === id;
}

// Satır içi paneller için: kayıt döndürür, unregister fonk. çağrılınca çıkar.
export function pushBackLayer(close: () => void): () => void {
  const id = Symbol('back-layer');
  layerStack.push({ id, close });
  return () => {
    const index = layerStack.findIndex((entry) => entry.id === id);
    if (index !== -1) layerStack.splice(index, 1);
  };
}

// En üstteki katmanı (modal veya panel) kapatır. Kapatılacak katman yoksa false.
export function closeTopLayer(): boolean {
  const top = layerStack[layerStack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}
