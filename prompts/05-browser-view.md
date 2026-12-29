Baca dulu BRIEF.md poin 5. Buat browser view di `public/` (HTML + JavaScript biasa, tanpa framework dan tanpa build step), disajikan oleh server Express yang sama dengan `POST /handover`. Jangan commit. Jangan ubah BRIEF.md, PLAN.md, data/, prompts/.

## 1. Data contoh
`GET /sample` mengembalikan `{ hotel, events, proseText }` dari `data/events.json` dan `data/night-logs.md`. File dibaca saat request, bukan di-hardcode di JS.

## 2. Halaman `public/index.html` + `public/app.js` + `public/style.css`
- Header: nama hotel, pilihan pagi (`<input type="date">`, default 2026-05-30, plus tombol cepat 29 Mei / 30 Mei), dan tombol "Generate handover".
- Saat request berjalan: tampilkan "Generating handover… (first run can take ~10–60 s)", dan tombol dinonaktifkan.
- Saat gagal (HTTP bukan 2xx, jaringan putus, atau JSON rusak): kotak error merah berisi status, `error`, dan `reason` dari server, plus tombol "Retry" yang mengulang request yang sama. Kegagalan tidak boleh tampil seperti handover kosong.
- `warnings` ditampilkan paling atas dengan kotak kuning.
- Item dikelompokkan menjadi tiga bagian sesuai urutan dari server: "Act now" (act), "Pending" (pending), "FYI" (fyi).
  - Tiap item menampilkan: badge state (still open / new tonight / newly resolved / resolved earlier), teks, kamar, dan flag (contradiction, ambiguous date, untrusted instruction, dll., masing-masing dengan note).
  - Item `resolved_earlier` disembunyikan secara default di balik toggle "Show resolved earlier".
- Klik item → panel "Evidence" menampilkan setiap ref: id, jenis (event/prose), malam, dan teks asli dari `sources`.
- Respons ber-items kosong ditampilkan sebagai "No items", bersama warnings-nya. Jangan pernah tampilkan "all clear".

## 3. Keamanan
- SEMUA teks dari server dimasukkan dengan `textContent` atau `createElement`. Dilarang memakai `innerHTML`, `insertAdjacentHTML`, atau template string yang dimasukkan ke HTML.
- Tes: sumber berisi `<img src=x onerror=alert(1)>` harus tampil sebagai teks.
- Tambahkan header `Content-Security-Policy: default-src 'self'` untuk halaman statis.

## 4. Tes
- supertest: `GET /` 200 HTML; `GET /sample` berisi 26 event dan prosa; header CSP ada.
- Tes statis sederhana: `public/app.js` tidak memuat `innerHTML` atau `insertAdjacentHTML` (cek dengan regex di vitest).
- Cek manual di DevCatz (https://vouch-handover.localhost):
  - pilih 29 Mei → generate → klik item 312 → evidence menampilkan evt_0010, kutipan prosa Mandarin, dan evt_0012;
  - pilih 30 Mei → item 214 menampilkan teks catatan tamu sebagai teks biasa;
  - matikan jaringan atau kirim tanggal rusak → error + Retry.
  Ambil screenshot kalau bisa.

Jalankan `npm test` dan `npm run build`; keduanya harus lulus. Laporan singkat: file baru dan file diubah (dipisah), hasil tes, dan hasil cek manual.
