Baca dulu BRIEF.md (bagian "Input and output") dan PLAN.md (bagian 1.1–1.2). Kerjakan HANYA validasi input, normalisasi event, dan pembagian shift. Ekstraksi prosa, rekonsiliasi, dan UI belum dikerjakan. Kode dibuat kecil dan mudah dibaca. Jangan commit, owner commit sendiri. Jangan ubah BRIEF.md, PLAN.md, atau data/.

## 1. Validasi request — `src/schema.ts` (zod)
- `hotel`: `{ id: string tidak kosong, name: string, timezone: "+HH:MM" | "-HH:MM" }`. Offset harus di antara -12:00 dan +14:00. Field tambahan seperti `rooms` boleh.
- `events`: array berisi objek event:
  - `id`: string tidak kosong. Id ganda ditolak dengan 400.
  - `timestamp`: ISO 8601 dan WAJIB punya offset (`Z` atau `±HH:MM`), dicek dengan regex. Tanggal dan jamnya juga harus benar-benar ada: tolak `2026-02-30T...`. `Date` di JavaScript diam-diam menggeser tanggal seperti itu, jadi cek dengan round-trip.
  - `type`: string. `description`: string. `status`: string.
  - `room` dan `guest`: string atau null. Angka (mis. `204`) ditolak dengan 400. Nilai yang tidak ada dijadikan null.
  - Field tambahan boleh dan tetap disimpan.
- `proseText`: string (boleh kosong).
- `morningDate`: `YYYY-MM-DD` dan tanggalnya harus benar-benar ada.
- Setiap kegagalan → 400 `{ "error": "invalid_request", "details": [{ "path", "message" }] }`. JSON rusak sudah dibalas 400; pertahankan.
- Nilai `status` yang tidak dikenal (selain `resolved`, `unresolved`, `pending`) TIDAK ditolak. Simpan nilainya dan beri warning.

## 2. Waktu dan shift — `src/time.ts` (fungsi murni, tanpa library tanggal, tanpa zona waktu sistem)
- `toLocal(instantMs, tz)` mengembalikan tanggal lokal (`YYYY-MM-DD`) dan jam lokal (`HH:MM`) menurut offset hotel. Bandingkan berdasarkan instant; offset event bisa berbeda dari offset hotel.
- `shiftMorningOf(instantMs, tz)`: kalau jam lokal sebelum 07:00, kembalikan tanggal lokal itu; selain itu, kembalikan tanggal lokal berikutnya. Jadi 23:40 tanggal 29 Mei masuk shift pagi 30 Mei, dan 05:15 tanggal 30 Mei juga masuk pagi 30 Mei.
- `cutoffMs(morningDate, tz)` = `morningDate`T07:00 menurut offset hotel. Event hanya ikut kalau `instant < cutoff`. Tulis di komentar bahwa event tepat pukul 07:00 dihitung masuk shift siang.
- Event dengan jam lokal antara 07:00 dan 22:00 tetap masuk pagi berikutnya, ditambah warning "event outside usual night-shift hours" beserta id-nya.

## 3. Normalisasi — `src/normalize.ts`
`normalizeEvents(req)` mengembalikan `{ included: NormalizedEvent[], excluded: { id, reason }[], warnings: string[] }`.
- `NormalizedEvent` = field asli + `instantMs`, `localDate`, `localTime`, `shiftMorning`, `tonight` (= `shiftMorning === morningDate`).
- Urutkan berdasarkan `instantMs`, lalu `id`. Urutan di file input sengaja diacak.
- Event yang dibuang adalah event sesudah cutoff, dengan reason `after_cutoff`.
- Feed kosong (tidak ada event DAN `proseText` kosong) → tambah warning `"No input received; verify the feed."`.
- Ada event tapi tidak satu pun dari malam itu → tambah warning `"No events logged for the shift ending <morningDate> 07:00; verify the feed."`. Jangan menyatakan malamnya sepi.

## 4. Endpoint — `POST /handover` (sementara)
Validasi, normalisasi, lalu balas 200 `{ morningDate, items: [], sources: {}, warnings, debug: { included: [ids], excluded: [...], tonight: [ids] } }`. `items` dan `sources` diisi di langkah berikutnya.
Log satu baris JSON per request berisi `requestId`, `hotelId`, `morningDate`, jumlah event included, excluded, dan tonight, serta warnings.

## 5. Tes (vitest + supertest), memakai fixture dari `data/events.json`
- `shiftMorningOf`:
  - 2026-05-28T23:30+08:00 → 2026-05-29
  - 2026-05-29T23:40+08:00 → 2026-05-30
  - 2026-05-30T05:15+08:00 → 2026-05-30
  - 2026-05-29T16:00:00Z dengan hotel +08:00 → 2026-05-30
- Pagi 2026-05-29:
  - 17 event ikut, 9 dibuang: evt_0014, evt_0018–0023, evt_0025, evt_0026.
  - Tonight = evt_0012, 0013, 0015, 0016, 0017.
- Pagi 2026-05-30:
  - Ke-26 event ikut.
  - Tonight = evt_0014, 0018–0023, 0025, 0026 (9 event).
  - evt_0014 ditempatkan menurut timestamp-nya, bukan menurut posisinya di file.
- Urutan: evt_0024 (26 Mei 23:25) ada sebelum evt_0006 (26 Mei 23:50).
- Masing-masing berikut dibalas 400:
  - morningDate `2026-02-30`
  - morningDate `30-05-2026`
  - timestamp tanpa offset
  - timestamp `"not a date"`
  - `room: 204` (angka)
  - `events` bukan array
  - `hotel` tidak ada
  - timezone `"SGT"`
  - id event ganda
  - JSON rusak
- Feed kosong → 200 dengan warning `"No input received; verify the feed."`.

Jalankan `npm test` dan `npm run build`; keduanya harus lulus. Akhiri dengan laporan singkat: file yang diubah, hasil tes, dan keputusan yang perlu dicatat di DECISIONS.md.
