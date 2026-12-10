# Yeni Bolt Hesabına Taşıma Rehberi

Projeyi başka bir Bolt hesabına yüklediğinizde Bolt, `supabase/migrations/` klasöründeki migration dosyalarını sırayla çalıştırır.

## Taşıma Sonrası "Failed to fetch" Hatası (En Sık Sorun)

Bu proje başka bir Bolt hesabına taşındığında kayıt/girişte "Failed to fetch" hatası oluşmaması için Supabase bağlantısı yalnızca derleme ortamındaki `VITE_SUPABASE_URL` ve `VITE_SUPABASE_ANON_KEY` değerlerinden alınır. Kaynak kodda eski bir proje adresi veya anahtar yedeği bulunmaz; böylece uygulama yanlış hesaba sessizce bağlanamaz.

### Taşıma sonrası kontrol

1. Yeni Bolt hesabının Supabase bağlantı ayarlarının yüklendiğinden emin olun; bu değerler gizli tutulur ve GitHub'a eklenmez.
2. `supabase/migrations/` klasöründeki göç dosyalarının yeni veritabanına uygulandığını kontrol edin. Bu dosyalar `categories`, `subcategories` ve `words` tablolarını da kurar.
3. Uygulamadaki "Bağlantıyı test et" düğmesini kullanın.
4. Native APK oluşturulacaksa APK'yı yeni bağlantı ayarlarıyla yeniden derleyin.

Yeni hesap yeni bir Supabase projesi oluşturduğunda eski kullanıcılar ve kelimeler otomatik taşınmaz. Eski veriler gerekiyorsa ayrıca dışa aktarma/içe aktarma yapılmalıdır.

### Bolt'a Yapıştırılacak Hazır Mesaj

> Yeni Bolt hesabına taşınan projede kayıt/girişte "Failed to fetch" hatası alıyorum. Lütfen yalnızca bağlantı ve veritabanı taşıma sorununu düzeltin. Kaynak kodda Supabase adresi/anahtarı için eski proje yedeği bırakmayın; `VITE_SUPABASE_URL` ve `VITE_SUPABASE_ANON_KEY` değerlerini merkezi bağlantı dosyasından kullanın. `supabase/migrations/` klasöründeki tüm göçlerin yeni veritabanına uygulandığını doğrulayın. Mevcut özellikleri değiştirmeyin ve ardından web derlemesini ve gerekiyorsa native APK'yı yeniden oluşturun.

## Diğer Bilgiler

## Otomatik Olanlar

- Kullanıcıların kelimeleri ve kelime listeleri oluşturulabilir.
- E-posta onayı olmadan kayıt ve giriş yapılabilir.
- Kelime görselleri için depolama alanı hazırlanır.
- Geri dönüşüm kutusu için silinen kelimeler korunur.
- Öğrenme durumu, doğru-yanlış sayıları ve tamamlanan oyunlar kaydedilir.

## AI Görsel Üretimi

AI görsel üretimi için Supabase Edge Functions bölümündeki mevcut proje secret ayarları kullanılır. Bu ayarlar bulunmuyorsa kullanıcılar görselleri elle yükleyebilir veya görsel adresi ekleyebilir.

## Doğrulama

Yeni hesapta önizlemeyi açtığınızda:

1. Kayıt olun ve tekrar giriş yapın.
2. Bir kelime listesi oluşturup kelime ekleyin.
3. Kelimeye görsel ekleyin.
4. Tüm oyunları ve iki dinleme modunu açıp deneyin.
5. Bir kelimenin tüm 12 oyunu tamamlanmadan otomatik olarak “Öğrenildi” durumuna geçmediğini kontrol edin.
6. Öğrenme durumunu kelime kartından manuel olarak değiştirebildiğinizi kontrol edin.
