/*
# Cümle listesi adı benzersizliği (kullanıcı başına)

1. Amaç
- Kelime tarafındaki `categories_user_name_unique` kuralının cümle karşılığı:
  aynı kullanıcının aynı ada (büyük/küçük harf ve baş/son boşluk farkını yok
  sayarak) ikinci bir cümle listesi oluşturmasını veritabanı düzeyinde engellemek.

2. Değişen tablolar
- `sentence_lists`: yeni kısmi benzersiz indeks `sentence_lists_user_name_unique (user_id, lower(btrim(name)))`.
  Mevcut veri incelendi; mükerrer ad yok, indeks sorunsuz oluşturulur. Kullanıcı
  verisi silinmez veya değiştirilmez.

3. Güvenlik
- RLS veya policy değişikliği yok; yalnızca bütünlük kısıtı eklenir.

4. Notlar
- İndeks idempotenttir (IF NOT EXISTS). Kelime tablolarına dokunulmaz.
- Aynı Fince cümle için tablo düzeyinde benzersizlik bilinçli olarak eklenmedi:
  uygulama mükerrer cümleleri taşıma/kopyalama sırasında kullanıcıya sorarak yönetir.
*/

CREATE UNIQUE INDEX IF NOT EXISTS sentence_lists_user_name_unique
ON sentence_lists (user_id, lower(btrim(name)));
