Baca dulu BRIEF.md bagian "Deliverables". Siapkan deploy ke Render dan dokumentasi akhir. Jangan commit atau push; owner yang melakukannya, karena Render membaca repo GitHub publik kenshinant1982/vouch-handover. Jangan ubah BRIEF.md, PLAN.md, data/, prompts/. Jangan baca .env.

## 1. Render — `render.yaml`
- Web service Node: build `npm ci && npm run build`, start `npm start`, health check `/health`.
- Env (tanpa nilai rahasia di file): `LLM_API_KEY` (sync: false), `LLM_BASE_URL=https://api.deepseek.com`, `LLM_MODEL=deepseek-v4-pro`, `LLM_THINKING=disabled`, `LLM_TIMEOUT_MS=90000`.
- Pastikan server listen di `process.env.PORT` dan `0.0.0.0`.
- Pastikan `data/` ikut ter-deploy, karena `GET /sample` membacanya.
- Tulis langkah untuk owner: hubungkan repo di Render, isi LLM_API_KEY di dashboard, dan catat URL hasil deploy.

## 2. Contoh curl — `scripts/sample-request.mjs` + README
- Script Node yang mencetak body JSON request dari data contoh untuk morningDate tertentu, supaya curl bisa dipakai tanpa menyalin JSON panjang:
  `node scripts/sample-request.mjs 2026-05-30 | curl -s -X POST https://<app>.onrender.com/handover -H "Content-Type: application/json" --data-binary @-`
- Tulis juga versi Windows CMD satu baris.
- Contoh feed kosong (body dari BRIEF) → warning.
- Contoh body rusak → 400.

## 3. README.md (bahasa Inggris, singkat)
Isi: apa yang dibangun, URL browser dan API (placeholder `<RENDER_URL>`, diisi owner), cara menjalankan lokal (npm, DevCatz), curl, cara menjalankan tes, struktur folder, dan env.

## 4. DECISIONS.md (bahasa Inggris), mengikuti BRIEF bagian Deliverables poin 4
Ambil bahan dari laporan tim di tiap tahap. Isinya:
- **Built and skipped:** pipeline (validasi → shift → ekstraksi prosa → verifikasi → thread → state/prioritas → template teks); yang dilewati: teks item dari LLM, database, multi-hotel queue, auth.
- **Reconciliation:** aturan thread (relatesTo terverifikasi, family + irisan kamar, "Re:/Update on" untuk reopen), definisi state, `no_update_since`, keterbatasannya.
- **Grounding:**
  - LLM hanya mengekstrak;
  - quote harus substring persis;
  - kamar harus ada di quote;
  - link divalidasi (ada, sebelum malam itu, kamar sama);
  - cakupan baris → `not_extracted`;
  - `summary_en` ditolak kalau angka atau kamarnya tidak ada di quote;
  - contradiction dan ambiguous_date dihitung di kode;
  - instruksi di data diberi flag dan tidak pernah dijalankan;
  - kegagalan → 502;
  - feed kosong → warning.
- **AI help + one verified claim.** Pilih yang paling kuat dari temuan nyata:
  - Klaim: fixture/verifikator mengandaikan model memberi flag contradiction dan ambiguous_date.
  - Diperiksa dengan: `npm run try:prose` terhadap DeepSeek sungguhan.
  - Hasil: model tidak memberi flag pada 312, 205, dan 208.
  - Perbaikan: aturan di kode; sebutkan commit-nya.
  - Kasus timeout atau thinking juga bisa dipakai: 30 detik hardcoded → timeout → `LLM_TIMEOUT_MS` + thinking disabled, 55 detik → 9,4 detik.
  Sertakan perintah, hasil, dan hash commit (lihat `git log --oneline`).
- **Hours 3–6:**
  - teks item dari LLM dengan validator angka/kamar/nama;
  - evaluasi pada log tak dikenal dan multi-bahasa;
  - deteksi kontradiksi semantik;
  - cache persisten;
  - antrian per hotel;
  - metrik grounding per hotel.
- **Surprise:** kandidatnya data yang berisi perintah ke tool, prosa Mandarin yang bertentangan dengan event, dan model yang lolos grounding tapi melewatkan kontradiksi.
- **Limits on unseen input:**
  - header malam harus bertanggal;
  - regex instruksi terbatas;
  - penggabungan thread berbasis kamar dan family bisa keliru;
  - cache in-memory;
  - satu panggilan LLM per malam.

## 5. Cek
Jalankan `npm ci`, `npm run build`, `npm start` dengan PORT=4000, lalu panggil curl ke localhost:4000 dengan sample-request untuk 2026-05-29 dan 2026-05-30. Laporkan ringkas jumlah item per priority. Jalankan juga `npm test`.

Laporan: file baru dan file diubah (dipisah), hasil cek, dan langkah yang harus owner lakukan di Render.
