import { supabase } from '@/lib/supabase';

const BUCKET = 'word-images';
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export function validateImageFile(file: File): string | null {
  if (!(file.type in EXTENSIONS)) {
    return 'Yalnızca PNG, JPG, JPEG veya WEBP dosyası yükleyebilirsiniz.';
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'Dosya 5 MB boyutunu aşamaz.';
  }
  return null;
}

export async function uploadWordImage(userId: string, file: File): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '3600' });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// Cümle görselleri, kelime görselleriyle aynı sahiplik politikasından geçer:
// yolun ilk klasörü kullanıcı kimliği olmalıdır. Cümleler ayrıca sentences/
// alt klasöründe tutulur → "{userId}/sentences/{uuid}.{ext}".
export async function uploadSentenceImage(userId: string, file: File): Promise<string> {
  const path = `${userId}/sentences/${crypto.randomUUID()}.${EXTENSIONS[file.type] ?? 'png'}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '3600' });
  if (error) throw new Error('Görsel yüklenemedi: ' + (error.message || 'bilinmeyen hata'));
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
