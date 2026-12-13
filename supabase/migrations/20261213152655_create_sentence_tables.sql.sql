/*
# Cümle öğrenme sistemi tabloları

1. Amaç
- Kelime sisteminden TAMAMEN BAĞIMSIZ bir cümle öğrenme sistemi ekler.
- Mevcut `categories`, `words`, `folders`, `subcategories` tabloları ve verileri etkilenmez.

2. Yeni Tablolar
- `sentence_lists`: kullanıcının cümle listeleri (kelime listelerinden bağımsız).
  - `id` uuid PK
  - `user_id` uuid, auth.users referansı, varsayılan auth.uid()
  - `name` text (1-80 karakter)
  - `position` integer, sıralama için
  - `created_at` timestamptz
- `sentences`: cümle kayıtları.
  - `id` uuid PK
  - `user_id` uuid, varsayılan auth.uid()
  - `finnish` text (1-500 karakter) — Fince cümle
  - `turkish` text (1-500 karakter) — Türkçe anlam
  - `list_id` uuid, `sentence_lists` referansı, NULL olabilir (listesiz cümleler)
  - `grammar_note` text (0-1000) — dilbilgisi/kullanım notu
  - `focus_expression` text (0-120) — boşluk doldurma oyunu için odak ifade
  - `image_url`, `image_source`, `image_credit` — görsel bilgileri
  - `is_favorite` boolean
  - `learning_status` ('not_studied' | 'learned' | 'review')
  - `learning_status_manual` boolean
  - `completed_game_types` text[]
  - `game_progress` jsonb — oyun bazında ilerleme
  - `correct_count`, `wrong_count`, `review_count` integer
  - `learned_at`, `last_studied_at`, `deleted_at`, `created_at`, `updated_at` timestamptz

3. Güvenlik
- Her iki tabloda RLS etkin; yalnızca `authenticated` rolüne CRUD yetkisi.
- Her kullanıcı yalnızca kendi satırlarını görebilir/güncelleyebilir/silebilir (auth.uid() = user_id).
- `service_role` gerektirirse ileride ayrı yetkilendirme eklenir (görsel üretim fonksiyonu doğrudan tabloya yazmaz; URL frontend'den gelir).

4. Notlar
- `sentences.list_id`silme davranışı: liste silinirse cümleler kaybolmaz; listesiz kalır (ON DELETE SET NULL... uygulanmadı, uygulama katmanında yönetilir; FK NO ACTION).
- CEFR seviye alanı bilinçli olarak eklenmedi (kullanıcı talebi).
- Örnek cümle alanları yok: cümlenin kendisi zaten cümledir.
- Çevrimdışı destek için `updated_at` her yazıda güncellenir (sunucu-kazanır çakışma çözümü ile uyumlu).
*/

CREATE TABLE IF NOT EXISTS sentence_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) >= 1 AND char_length(btrim(name)) <= 80),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sentences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  finnish text NOT NULL CHECK (char_length(btrim(finnish)) >= 1 AND char_length(btrim(finnish)) <= 500),
  turkish text NOT NULL CHECK (char_length(btrim(turkish)) >= 1 AND char_length(btrim(turkish)) <= 500),
  list_id uuid REFERENCES sentence_lists(id),
  grammar_note text CHECK (grammar_note IS NULL OR char_length(grammar_note) <= 1000),
  focus_expression text CHECK (focus_expression IS NULL OR (char_length(btrim(focus_expression)) >= 1 AND char_length(btrim(focus_expression)) <= 120)),
  image_url text,
  image_source text CHECK (image_source IS NULL OR image_source = ANY (ARRAY['upload'::text, 'ai_generated'::text, 'google_ai_mode'::text])),
  image_credit text,
  is_favorite boolean NOT NULL DEFAULT false,
  learning_status text NOT NULL DEFAULT 'not_studied' CHECK (learning_status = ANY (ARRAY['not_studied'::text, 'learned'::text, 'review'::text])),
  learning_status_manual boolean NOT NULL DEFAULT false,
  completed_game_types text[] NOT NULL DEFAULT '{}'::text[],
  game_progress jsonb NOT NULL DEFAULT '{}'::jsonb,
  correct_count integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  wrong_count integer NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
  review_count integer NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  learned_at timestamptz,
  last_studied_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sentences_user_list_idx ON sentences (user_id, list_id);
CREATE INDEX IF NOT EXISTS sentence_lists_user_idx ON sentence_lists (user_id, position);

ALTER TABLE sentence_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE sentences ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON sentence_lists TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON sentences TO authenticated;

DROP POLICY IF EXISTS "Users can view own sentence lists" ON sentence_lists;
CREATE POLICY "Users can view own sentence lists"
ON sentence_lists FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own sentence lists" ON sentence_lists;
CREATE POLICY "Users can insert own sentence lists"
ON sentence_lists FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own sentence lists" ON sentence_lists;
CREATE POLICY "Users can update own sentence lists"
ON sentence_lists FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own sentence lists" ON sentence_lists;
CREATE POLICY "Users can delete own sentence lists"
ON sentence_lists FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own sentences" ON sentences;
CREATE POLICY "Users can view own sentences"
ON sentences FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own sentences" ON sentences;
CREATE POLICY "Users can insert own sentences"
ON sentences FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own sentences" ON sentences;
CREATE POLICY "Users can update own sentences"
ON sentences FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own sentences" ON sentences;
CREATE POLICY "Users can delete own sentences"
ON sentences FOR DELETE
TO authenticated
USING (auth.uid() = user_id);
