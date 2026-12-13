export const GOOGLE_AI_MODE_SEARCH_URL = 'https://www.google.com/search?udm=50&q=';

export const GOOGLE_AI_IMPORT_PROMPT = `Lütfen sana verdiğim metni, belgeyi veya fotoğraftaki yazıyı incele.
1. Eğer metindeki Fince kelimeler cümle içinde çekimli haldeyse, bunları durum eklerinden arındırarak yalın hallerine (perusmuoto) getir. Türkçe kelimeleri de aynı şekilde yalın hallerine ayıkla.
2. ÇEVİRİ KURALI:
- Eğer sana bir metin, belge veya fotoğraf verdiysem (yani kelimeler bir bağlam içindeyse); Fince kelimelerin Türkçe karşılıklarını, o cümledeki/metindeki anlamlarına göre çevir.
- Eğer sana sadece bağlamsız bir kelime listesi verdiysem; Fince kelimelerin karşısına sadece o kelimenin en yaygın/varsayılan sözlük anlamını yaz.
3. Elde ettiğin kelimeleri sadece 'Fince - Türkçe' formatında, alt alta bir liste olarak yaz. Başka hiçbir açıklama ekleme.

Ardından, iki boşluk bırakarak "ÖRNEK CÜMLELER" başlığı altında; yukarıdaki listede yer alan her bir kelime için anlaşılır, basit birer Fince cümle kur ve hemen karşısına bu cümlenin Türkçe anlamını yaz. Bunları da sadece 'Fince Cümle - Türkçe Cümle' formatında alt alta listele.
Çıktıyı, doğrudan kopyalayıp yapıştırabileceğim şekilde, fazladan sohbet veya açıklama metni olmadan sadece listeler halinde ver.`;

export const GOOGLE_AI_SENTENCE_IMPORT_PROMPT = `Lütfen sana verdiğim metni, belgeyi veya fotoğraftaki yazıyı incele.
1. İçindeki Fince cümleleri olduğu gibi ayıkla. Cümleleri özetleme, kısaltma veya değiştirme; birebir aynen koru. Noktalama işaretleri (virgül, nokta, tire, iki nokta) ve büyük/küçük harfler aynen kalmalıdır.
2. Her Fince cümlenin hemen karşısına, o cümlenin doğal ve akıcı Türkçe çevirisini yaz.
3. Cümlelerin sırasını koru.
4. Çıktıyı SADECE şu biçimde, alt alta ver; her satıra bir cümle çifti:
Fince cümle | Türkçe anlamı
5. "ÖRNEK CÜMLELER" gibi bir bölüm açma, başlık ekleme, sohbet veya açıklama yazma; yalnızca listeyi ver.`;

export const GOOGLE_AI_SENTENCE_TRANSLATE_PROMPT = `Lütfen sana verdiğim Türkçe metni, belgeyi veya fotoğraftaki yazıyı incele.
1. İçindeki her Türkçe cümleyi doğal ve akıcı Fince'ye çevir. Cümleleri özetleme, kısaltma veya değiştirme; anlamı birebir koru.
2. Cümlelerin sırasını koru.
3. Çıktıyı SADECE şu biçimde, alt alta ver; her satıra bir cümle çifti:
Fince cümle | Türkçe anlamı
4. "ÖRNEK CÜMLELER" gibi bir bölüm açma, başlık ekleme, sohbet veya açıklama yazma; yalnızca listeyi ver.
Not: Eğer verdiğim metin zaten Fince/Türkçe çiftler halindeyse, çiftleri bozmadan yalnızca eksik çevirileri tamamla ve aynı biçimde listele.`;
