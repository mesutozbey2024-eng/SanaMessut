// Örnekler tam sıfır (dijital sessizlik) ise Chrome arka planda "duyulabilir ses yok"
// kabul edip ses odağını bırakabiliyor; ±1 genlik kulak duyusuz ama duyulabilir sayılır.
const SAMPLE_AMPLITUDE = 2;

export function createSilentWavUrl(durationSeconds = 1, sampleRate = 8000): string {
  const dataSize = durationSeconds * sampleRate * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < dataSize / 2; i += 1) {
    view.setInt16(44 + i * 2, i % 2 === 0 ? SAMPLE_AMPLITUDE : -SAMPLE_AMPLITUDE, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}
