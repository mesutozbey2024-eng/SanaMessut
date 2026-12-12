type Layer = { id: symbol; onClose: () => void; isModal: boolean };

// Hem modallar hem de sayfa içi paneller bu tek yığına kaydolur; sistem geri
// tuşu en üstteki katmanı kapatır (LIFO: en son açılan ilk kapanır).
const layers: Layer[] = [];
let savedBodyOverflow = '';
let openModalCount = 0;

function lockBodyScroll(): void {
  if (openModalCount === 0) savedBodyOverflow = document.body.style.overflow;
  openModalCount += 1;
  document.body.style.overflow = 'hidden';
}

function unlockBodyScroll(): void {
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) document.body.style.overflow = savedBodyOverflow;
}

export function pushBackLayer(onClose: () => void): () => void {
  const id = Symbol('back-layer');
  layers.push({ id, onClose, isModal: false });
  return () => {
    const index = layers.findIndex((layer) => layer.id === id);
    if (index !== -1) layers.splice(index, 1);
  };
}

export function openModal(onClose: () => void): symbol {
  const id = Symbol('modal');
  layers.push({ id, onClose, isModal: true });
  lockBodyScroll();
  return id;
}

export function closeModal(id: symbol): void {
  const index = layers.findIndex((layer) => layer.id === id);
  if (index === -1) return;
  const wasModal = layers[index].isModal;
  layers.splice(index, 1);
  if (wasModal) unlockBodyScroll();
}

export function isTopModal(id: symbol): boolean {
  return layers[layers.length - 1]?.id === id;
}

export function closeTopLayer(): boolean {
  const top = layers[layers.length - 1];
  if (!top) return false;
  top.onClose();
  return true;
}
