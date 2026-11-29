# Manga Atölyesi · Vercel

1. ZIP'i çıkar ve içindeki dosyaları bir GitHub deposunun köküne yükle. Depo kökünde `package.json`, `vercel.json`, `api` ve `public` birlikte bulunmalı.
2. Vercel'de **Add New → Project** ile bu depoyu içe aktar. Framework olarak **Other** kullan.
3. Projenin **Storage** bölümünde **Public Blob** oluştur ve projeye bağla. `BLOB_READ_WRITE_TOKEN` ortam değişkeni bağlanır.
4. Vercel ayarlarında MANGA_ADMIN_PASSWORD ve en az 32 karakterlik ayrı, rastgele MANGA_SESSION_SECRET değerini ekle. Kullanıcı adı Sakarya. MANGA_ADMIN_USERNAME ile değiştirebilirsin.
5. Deploy et. Okuyucu herkese açık, bölüm hazırlama ve düzenleme yöneticiye açık.

## Türkçe çeviri

Varsayılan çeviri, destekleyen tarayıcının İngilizce–Türkçe modelini kullanır. Tarayıcıdan bağımsız çeviri için Vercel'e isteğe bağlı `MANGA_OPENAI_API_KEY` Secret değişkenini ekleyip yeniden deploy et. Bu ayar etkin olduğunda tespit edilen diyalog metni OpenAI API'sine gönderilir. API kullanımı ayrı ücretlendirilebilir. İsteğe bağlı `MANGA_OPENAI_MODEL` ayarı verilmezse `gpt-4.1-mini` kullanılır.

Bölüm bağlantısı ve MHTML aynı sayfa hazırlama akışını kullanır. URL'den içe aktarma, görsellerin kaynak HTML'de bulunmasına ve kaynak sunucunun istekleri kabul etmesine bağlıdır. Kaynak erişim vermiyorsa veya görselleri yalnızca JavaScript çalıştıktan sonra üretiyorsa MHTML ile içe aktar.

Tarayıcı ilk kullanımda dil modelini indiriyorsa yönetim panelindeki **Çeviri modelini hazırla** düğmesini kullan. Model hazır olunca bölümü işle. Çeviri motoru açılmazsa önizleme özgün görsellerle açılır ve sebep yayımlama düğmesinin yanında gösterilir.

Taslak önizlemesindeki **OCR ve çeviri kontrolü** bölümünde her alanın İngilizcesini ve Türkçesini düzenleyebilirsin. İngilizceyi değiştirdiğinde **Bu alanı çevir** ile tekrar çevir veya Türkçe metni gir. **Bu sayfayı yeniden oluştur** işlemi özgün sayfayı kullanarak yazıları kayıtlı konumlarına yerleştirir. Çizim üzerinde güvenli biçimde temizlenemeyen alanlarda **Metni düzenle** düğmesiyle konumu elle seçebilirsin.

---

# v2 · Yenilikler

## Yerelde çalıştırma ve test

```bash
npm install
npm run build        # OCR dosyalarını public/ocr içine kopyalar
npm run dev          # http://localhost:3000 — Vercel gerekmez, veriler .local-blob/ içinde tutulur
npm test             # API, güvenlik, çeviri ve CBZ testleri
```

Yerel yönetici girişi: kullanıcı `Sakarya`, şifre `dev-password` (`MANGA_ADMIN_PASSWORD` ile değiştirilebilir).

## Yeni ortam değişkenleri (hepsi isteğe bağlı)

| Değişken | Açıklama |
| --- | --- |
| `MANGA_ANTHROPIC_API_KEY` | Sunucu çevirisi için Claude kullanır. `MANGA_ANTHROPIC_MODEL` verilmezse `claude-haiku-5-5`. Öncelik bu anahtardadır. |
| `MANGA_OPENAI_API_KEY` | Önceki gibi OpenAI. |

## Yeni özellikler

- **Görünürlük:** Her bölüm *Özel* (yalnızca yönetici), *Liste dışı* (bağlantıyı bilen okur) veya *Herkese açık* olabilir. Yeni bölümler varsayılan olarak **Özel** başlar; yayın kararı bilinçli verilir. Mevcut bölümler herkese açık kalır. Görünürlüğü seri sayfasından değiştirebilirsin.
- **Seri bilgileri:** Özgün ad, yazar, çizer, durum, türler ve özet. Okuyucudaki tür filtreleri artık bu verilerden oluşur. Sahte puan ve "haftanın en iyileri" alanları kaldırıldı; yerine bölüm sayısı ve son güncelleme geldi.
- **Çeviri sözlüğü (seri başına):** `Awakener = Uyanan` gibi terimler sunucu çevirisinde zorunlu kullanılır; her satırda yalnızca metinde geçen terimler istemle gönderilir. Düzenleme panelindeki **Sözlüğe ekle** düğmesiyle tek tıkla eklenir.
- **Çeviri belleği:** Elle düzelttiğin çeviriler tarayıcıda saklanır ve sonraki sayfalarda/bölümlerde önce bunlar kullanılır (tarayıcı ve sunucu çevirisi için). Aynı bölümdeki önceki çeviriler sunucuya bağlam olarak gönderilir; ton seçeneği (doğal/samimi/resmî) vardır.
- **CBZ dışa aktarma:** Bölümü `ComicInfo.xml` ile birlikte `.cbz` olarak indir (yönetici).
- **Okuyucu:** Kaldığın sayfa/kaydırma konumu hatırlanır, anasayfada "Kaldığın yerden devam et" görünür, bölüm sonunda sonraki bölüme geçilir, "Okundu" rozetleri, `Space/PageDown/[ ]` kısayolları. Çevrimdışı okuma için PWA (kurulabilir, okunan bölümler önbelleğe alınır).
- **Yönetim:** Bölüm silme, seri silerken görsellerin de silinmesi (önceden artık dosya kalıyordu), bölüm güncellenince eski görsellerin temizlenmesi.

## Güvenlik ve performans

- Giriş denemeleri sınırlandı (10 dakikada 8 hatalı deneme).
- Kitaplık okuması paralelleştirildi ve kısa süreli önbelleğe alındı; herkese açık yanıtlar CDN'de önbelleklenir, yönetici yanıtları asla.
- Seri/özet/tür gibi kullanıcı verileri HTML'e kaçışlanarak yazılır; güvenlik başlıkları (`nosniff`, `Referrer-Policy`, yönetim sayfasında `X-Frame-Options`) eklendi.

## Hukuki not

Bu araç, yüklediğin sayfaları çevirip yayımlar. Yalnızca yayın/çeviri hakkına sahip olduğun veya izin aldığın içerikleri **Herkese açık** yap. Başkasının telifli eserlerini izinsiz yayımlamak hak sahibinin haklarını ihlal edebilir; bu yüzden varsayılan görünürlük *Özel*dir.
