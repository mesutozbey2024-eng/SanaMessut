/*
# Cümlelerin liste sahipliğini RLS ile garanti etme

1. Amaç
- `sentences.list_id` içindeki her listenin, cümlenin sahibiyle AYNI kullanıcıya ait olması
  (`sentence_lists.user_id = auth.uid()`) veritabanı düzeyinde garanti edilir.
- Daha önce bir kullanıcı, kendi `user_id`'siyle ama başka bir kullanıcının listesini işaret eden
  bir `list_id` ile cümle ekleyebiliyordu. Bu boşluk kapatılır.

2. Değiştirilen Tablolar
- `sentences`: yalnızca RLS politikaları değişir; tablo, kolonlar ve veriler DOKUNULMAZ.
  - INSERT politikası: `list_id` NULL değilse, işaret edilen liste oturum sahibine ait olmalıdır.
  - UPDATE politikası: hem satır sahipliği (auth.uid() = user_id) hem de yeni `list_id` sahiplik
    kontrolü WITH CHECK ile uygulanır.
  - SELECT / DELETE politikaları: mevcut satır sahipliği kontrolüyle aynı kalır (yeniden yazılır,
    davranış değişmez).

3. Güvenlik Değişiklikleri
- `sentences` tablosundaki 4 politika, liste sahipliğini `EXISTS (SELECT 1 FROM sentence_lists sl
  WHERE sl.id = sentences.list_id AND sl.user_id = auth.uid())` alt sorgusuyla sıkılaştırılır.
- `sentence_lists` politikaları değişmez. Kelime tablolarına (`words`, `categories`, `folders`,
  `subcategories`) DOKUNULMAZ.
- Yetkiler aynıdır (yalnızca `authenticated` CRUD); grants değişmez.

4. Notlar
- Politika oluşturma idempotent olsun diye önce DROP POLICY IF EXISTS ile düşürülür.
- Migration, sıfırdan yeni bir veritabanında da sırayla çalışabilir (tablo oluşturma migration'ına bağımlıdır, öncesinde çalıştırılmamalıdır).
*/

DROP POLICY IF EXISTS "Users can view own sentences" ON sentences;
CREATE POLICY "Users can view own sentences"
ON sentences FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own sentences" ON sentences;
CREATE POLICY "Users can insert own sentences"
ON sentences FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND (
    list_id IS NULL
    OR EXISTS (
      SELECT 1 FROM sentence_lists sl
      WHERE sl.id = sentences.list_id AND sl.user_id = auth.uid()
    )
  )
);

DROP POLICY IF EXISTS "Users can update own sentences" ON sentences;
CREATE POLICY "Users can update own sentences"
ON sentences FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (
  auth.uid() = user_id
  AND (
    list_id IS NULL
    OR EXISTS (
      SELECT 1 FROM sentence_lists sl
      WHERE sl.id = sentences.list_id AND sl.user_id = auth.uid()
    )
  )
);

DROP POLICY IF EXISTS "Users can delete own sentences" ON sentences;
CREATE POLICY "Users can delete own sentences"
ON sentences FOR DELETE
TO authenticated
USING (auth.uid() = user_id);
