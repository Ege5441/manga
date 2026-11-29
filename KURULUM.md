# Manga Atölyesi · Vercel

1. ZIP'i çıkar ve içindeki dosyaları bir GitHub deposunun köküne yükle. Depo kökünde `package.json`, `vercel.json`, `api` ve `public` birlikte bulunmalı.
2. Vercel'de **Add New → Project** ile bu depoyu içe aktar. Framework olarak **Other** kullan.
3. Projenin **Storage** bölümünde **Public Blob** oluştur ve projeye bağla. `BLOB_READ_WRITE_TOKEN` ortam değişkeni bağlanır.
4. Vercel ayarlarında MANGA_ADMIN_PASSWORD ve en az 32 karakterlik ayrı, rastgele MANGA_SESSION_SECRET değerini ekle. Kullanıcı adı Sakarya. MANGA_ADMIN_USERNAME ile değiştirebilirsin.
5. Deploy et. Okuyucu herkese açık, bölüm hazırlama ve düzenleme yöneticiye açık.

## Türkçe çeviri

Varsayılan çeviri, destekleyen tarayıcının İngilizce–Türkçe modelini kullanır. Tarayıcıdan bağımsız çeviri için Vercel'e isteğe bağlı `MANGA_OPENAI_API_KEY` Secret değişkenini ekleyip yeniden deploy et. Bu ayar etkin olduğunda tespit edilen diyalog metni OpenAI API'sine gönderilir. API kullanımı ayrı ücretlendirilebilir. İsteğe bağlı `MANGA_OPENAI_MODEL` ayarı verilmezse `gpt-4.1-mini` kullanılır.

Bölüm bağlantısı ve MHTML aynı OCR, çeviri ve yerleştirme akışını kullanır. Balon içi metinler `b-1`, balon dışı metinler `m-1` biçiminde kimlik alır. URL'den içe aktarma, görsellerin kaynak HTML'de bulunmasına ve kaynak sunucunun istekleri kabul etmesine bağlıdır. Kaynak erişim vermiyorsa veya görselleri yalnızca JavaScript çalıştıktan sonra üretiyorsa MHTML ile içe aktar.

Tarayıcı ilk kullanımda dil modelini indiriyorsa yönetim panelindeki **Çeviri modelini hazırla** düğmesini kullan. Model hazır olunca bölümü işle. Çeviri motoru açılmazsa önizleme özgün görsellerle açılır. OCR'ın bulduğu alanlara önizlemeden Türkçe metin girebilirsin.

Taslak önizlemesindeki **OCR ve çeviri kontrolü** bölümünde her alanın İngilizcesini ve Türkçesini düzenleyebilirsin. İngilizceyi değiştirdiğinde **Bu alanı çevir** ile tekrar çevir veya Türkçe metni gir. **Bu sayfayı yeniden oluştur** işlemi özgün sayfayı kullanarak yazıları kayıtlı konumlarına yerleştirir. Çizim üzerinde güvenli biçimde temizlenemeyen alanlarda **Metni düzenle** düğmesiyle konumu elle seçebilirsin.
