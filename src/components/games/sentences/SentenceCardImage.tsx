interface SentenceCardImageProps {
  src: string | null;
  alt: string;
  className?: string;
}

// Cümle Kartları için: görsel varsa gösterir, yoksa aynı alanı tamamen boş bırakır
// (ikon, yazı veya "görsel yok" uyarısı gösterilmez).
export default function SentenceCardImage({ src, alt, className = '' }: SentenceCardImageProps) {
  if (!src) {
    return <div className={className} aria-hidden="true" />;
  }
  return <img src={src} alt={alt} className={`${className} object-cover`} loading="lazy" />;
}
