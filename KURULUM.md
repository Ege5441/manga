# Manga Atölyesi · Vercel

1. ZIP'i çıkar ve içindeki dosyaları bir GitHub deposunun köküne yükle. Depo kökünde `package.json`, `vercel.json`, `api` ve `public` birlikte bulunmalı.
2. Vercel'de **Add New → Project** ile bu depoyu içe aktar. Framework olarak **Other** kullan.
3. Projenin **Storage** bölümünde **Public Blob** oluştur ve projeye bağla. `BLOB_READ_WRITE_TOKEN` ortam değişkeni bağlanır.
4. Vercel ayarlarında MANGA_ADMIN_PASSWORD ve en az 32 karakterlik ayrı, rastgele MANGA_SESSION_SECRET değerini ekle. Kullanıcı adı Sakarya. MANGA_ADMIN_USERNAME ile değiştirebilirsin.
5. Deploy et. Okuyucu herkese açık, bölüm hazırlama ve düzenleme yöneticiye açık.
