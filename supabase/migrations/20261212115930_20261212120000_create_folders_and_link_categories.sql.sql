/*
# Klasör özelliği: iç içe klasör tablosu ve listeleri klasörlere bağlama

1. Amaç
- Kullanıcı kelime listelerini klasörler içinde gruplayabilsin.
- Klasörler iç içe (klasör içinde klasör içinde klasör) olabilsin; bu yüzden
  tablo kendi kendine referans veren (parent_id) tek bir "folders" tablosu olarak kuruldu.
- Mevcut tek seviyeli "subcategories" tablosu boş olduğu ve iç içe yapıyı
  desteklemediği için kullanılmadı; veri kaybı olmadan yerinde bırakıldı.

2. Yeni Tablolar
- `folders`
  - `id` (uuid, birincil anahtar)
  - `user_id` (uuid, owner; auth.uid() varsayılan)
  - `name` (text, klasör adı)
  - `parent_id` (uuid, kendi üst klasörü; null = kök düzey)
  - `position` (integer, sıralama)
  - `created_at` (zaman damgası)

3. Değiştirilen Tablolar
- `categories`: yeni `folder_id` sütunu (uuid, null olabilir; klasöre taşıma
  sırasında klasör silinirse liste kök düzeye döner — SET NULL).

4. Güvenlik
- `folders` üzerinde RLS etkin; yalnızca giriş yapmış kullanıcı kendi
  klasörlerini görebilir/düzenleyebilir (4 ayrı policy: select/insert/update/delete).
- `authenticated` rolüne CRUD yetkileri verildi; `anon` erişimi yok.

5. Notlar
- Geçiş idempotenttir (IF NOT EXISTS / DROP POLICY IF EXISTS) ve yeniden
  oluşturma akışında güvenle tekrar çalıştırılabilir.
- Mevcut listelerde hiçbir veri değişmez; `folder_id` başlangıçta NULL (kök).
*/

CREATE TABLE IF NOT EXISTS folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  parent_id uuid REFERENCES folders(id) ON DELETE SET NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE folders ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON folders TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_folder_id_fkey'
  ) THEN
    ALTER TABLE categories
      ADD COLUMN folder_id uuid REFERENCES folders(id) ON DELETE SET NULL;
  END IF;
END $$;

GRANT SELECT, INSERT (folder_id), UPDATE (folder_id) ON categories TO authenticated;

DROP POLICY IF EXISTS "select_own_folders" ON folders;
CREATE POLICY "select_own_folders" ON folders
FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_folders" ON folders;
CREATE POLICY "insert_own_folders" ON folders
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_folders" ON folders;
CREATE POLICY "update_own_folders" ON folders
FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_folders" ON folders;
CREATE POLICY "delete_own_folders" ON folders
FOR DELETE TO authenticated
USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS folders_user_parent_idx ON folders (user_id, parent_id);
