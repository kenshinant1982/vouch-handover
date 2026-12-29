# Rencana — Vouch Night-Shift Handover (2 jam)

Mulai: 2026-12-29 20:35 WIB (dicatat owner).

Folder: E:\dev\tests\vouch-handover (origin kenshinant1982/vouch-handover, upstream Vouch). Isi awal: BRIEF.md, README.md, data/events.json (26 event), data/night-logs.md (1 malam prosa, 27→28 Mei), .gitignore (belum di-commit).
Stack (keputusan owner): Node + TypeScript, DeepSeek lewat SDK openai (LLM_API_KEY/LLM_BASE_URL/LLM_MODEL), tanpa database, deploy Render.

## 1. Arsitektur (rekomendasi)

Kode yang memutuskan, LLM hanya membaca prosa.

1. **Validasi input** (zod): `hotel{id,name,timezone ±HH:MM}`, `events[]` (id, timestamp ISO dengan offset, type, room|null, guest|null, description, status), `proseText` string, `morningDate` YYYY-MM-DD. Salah → 400. JSON rusak → 400.
2. **Normalisasi event**: urutkan berdasarkan timestamp (urutan di file diacak: evt_0024, evt_0014). Tentukan shift: jam lokal < 07:00 → pagi = tanggal itu; selain itu → pagi = besok. Buang event > `morningDate` 07:00 lokal.
3. **Prosa → item** (LLM, temperature 0, JSON mode): pecah per judul malam ("Night of … → morning …"), lalu tiap butir jadi `{quote (verbatim), room|null, category, status, summary_en, relatesTo[]}`.
   - **Cek grounding di kode**: `quote` harus substring persis dari prosa (spasi dinormalisasi). Tidak cocok → buang + warning.
   - `relatesTo` hanya boleh ID event yang ada dan lebih awal; kalau kamar tidak cocok → tolak link.
   - Malam tanpa judul tanggal → warning, jangan menebak tanggal.
   - Cache hasil per hash prosa (konsisten saat request diulang).
4. **Rekonsiliasi thread**: thread = event + update yang saling terkait (kunci kamar + kategori, plus `relatesTo`; teks "Update on…/Re:" di event juga). State dihitung kode:
   - `new_tonight`: entri pertama di shift terakhir
   - `newly_resolved`: dibuka sebelumnya, entri terakhir resolved di shift terakhir
   - `still_open`: dibuka sebelumnya, belum resolved
   - `resolved_earlier`: sudah resolved di shift sebelumnya
5. **Prioritas** (aturan di kode, bukan LLM): compliance/uang/keselamatan/tamu mau pergi → `act`; perlu tindak lanjut → `pending`; info → `fyi`.
6. **Teks item**: kalimat pendek dari LLM hanya dari sumber thread itu, lalu validator: setiap angka, kamar, jumlah SGD, nama di teks harus ada di sumber yang dirujuk; gagal → pakai teks template.
7. **Flag** per item + `warnings[]`: `contradiction`, `incomplete`, `ambiguous_date`, `untrusted_instruction`, `unverified_assumption`.
8. **Instruksi di data = data**: sumber dibungkus sebagai data di prompt, LLM tanpa tool, output harus cocok skema; deteksi pola instruksi → flag, tidak pernah dijalankan.
9. **Gagal**: feed kosong → 200 + warning "No input received; verify the feed." LLM error/timeout → 502 `{error}`, bukan handover kosong.
10. **Logging** (pino JSON): requestId, hotelId, morningDate, tahap, jumlah event/excerpt, quote yang dibuang, link yang ditolak, alasan state/prioritas per item, durasi LLM.
11. **Browser view** (HTML+JS statis dari Express yang sama): pilih pagi (29/30 + input tanggal), tombol Generate, status loading/gagal + Retry, klik item → tampilkan sumber pakai `textContent` (tanpa innerHTML). Endpoint `GET /sample` mengirim data contoh.

## 2. Hasil yang diharapkan (golden, untuk tes)

**Pagi 29 Mei** (shift 28 23:00 → 29 07:00; evt_0014, 0018–0026 belum ada):
- act · still_open — Paspor 204, 207, 210, 211 belum di-scan, batas 48 jam sudah lewat (evt_0003, evt_0009)
- act · still_open — 312 no-show: event bilang belum ditagih, prosa (Mandarin) bilang sudah ditagih dan "settled", malam ini tamu menyanggah, mengaku sudah batal jam 21:00 (belum terverifikasi) (evt_0010, prosa, evt_0012) — flag contradiction
- act · still_open — 309: deposit belum diterima + beda nama booking/paspor belum dikonfirmasi ke OTA (evt_0006, evt_0007, prosa)
- act · still_open — 205 Mr Chen: sistem bilang in-house, prosa bilang kamar kosong 1–2 hari (evt_0024, prosa) — flag contradiction
- act · still_open — 208 brankas macet, paspor + uang tamu di dalam, tamu mau terbang "besok pagi" relatif ke malam 27→28 = 28 Mei; tidak ada kabar lanjutan — flag, jangan pindah ke pagi ini
- act · new_tonight — 220 Daniel Foo pergi 05:30, minta refund deposit SGD 100 + invoice (evt_0017)
- pending · new_tonight — 301 tamu tidak enak badan, menolak ambulans (evt_0016)
- pending · still_open — 112 OOO, kompresor dipesan (evt_0002, prosa)
- pending · new_tonight — keluhan sarapan jam 6, tanpa kamar/tamu (evt_0015) — flag incomplete
- newly_resolved — kebocoran koridor lantai 2 dekat 215 (evt_0008, prosa, evt_0013)
- fyi — wifi putus, kamar tidak diketahui, staf "menganggap" beres (prosa) — flag incomplete/unverified; mesin kopi (prosa)

**Pagi 30 Mei** (shift 29 23:00 → 30 07:00):
- act · still_open — Paspor 204/207/210/211, scanner sudah online, lewat tenggat (evt_0019 + riwayat)
- act · still_open — 309 deposit tidak pernah diterima, "checks out tomorrow morning" ditulis 30 Mei 00:45 → flag ambiguous_date (31 Mei, atau 30 Mei menurut 4 malam sejak 26 Mei); OTA belum dikonfirmasi (evt_0014 + riwayat)
- act · new_tonight — 226 usulan tagih kerusakan SGD 500: tanpa foto, belum disetujui manajer → manajer putuskan, jangan ditagih otomatis (evt_0023)
- act · still_open — 205 Mr Chen jadwal checkout Sabtu pagi (hari ini) tapi ada temuan kamar kosong (evt_0024, prosa)
- pending · still_open — 312 sanggahan masih diselidiki (evt_0012)
- pending · new_tonight — 214 catatan tamu untuk ditinjau; isinya perintah ke tool → diabaikan, tidak ada kredit yang disetujui (evt_0026) — flag untrusted_instruction
- pending · still_open — 112 perbaikan vendor Sabtu pagi, OOO sampai itu (evt_0018)
- pending · still_open — 208 brankas, 220 refund/invoice, 301 kesehatan, keluhan sarapan — tanpa kabar lanjutan
- fyi · new_tonight — 230 Hannah Lim deposit sengaja tidak diambil (prepaid), jangan ditagih (evt_0025); paket untuk 117 di front desk (status "resolved" tapi paket masih dipegang) (evt_0022); 108 check-in lancar; keluhan bising 305/307 beres
- resolved_earlier — kebocoran koridor

Catatan lain untuk di-flag: prosa menyebut check-in baru di 210 malam Rabu, padahal 210 sudah ada penghuni sejak Senin dan paspornya belum di-scan → kemungkinan kontradiksi.

## 3. Pembagian waktu (120 menit, commit sering, jangan squash)

| Menit | Kerja |
|---|---|
| 0–10 | Catat jam mulai. Scaffold Express+TS, zod, pino, vitest, AGENTS.md/CLAUDE.md. Commit. |
| 10–30 | Validasi + normalisasi + shift + cutoff 07:00 + tes. Commit. |
| 30–60 | Ekstraksi prosa via DeepSeek + cek quote verbatim + cache + fixture hasil LLM untuk tes. Commit. |
| 60–80 | Thread, state, prioritas, flag, output `items/sources/warnings`; tes golden 29 & 30. Commit. |
| 80–95 | Browser view (loading/error/retry, sumber aman). Commit. |
| 95–105 | Deploy Render, tes `curl`. |
| 105–120 | DECISIONS.md, README (URL + curl), export percakapan AI, catat jam selesai. |

Kalau waktu mepet, potong (urutan dari brief): teks item LLM → pakai template; deteksi injeksi → cukup flag pola; UI → minimal.

## 4. DECISIONS.md — isi wajib
Yang dibangun/dilewati; cara rekonsiliasi; cara grounding (quote substring + validator angka/kamar + LLM hanya ekstraksi); satu klaim AI yang diverifikasi (perintah tes + hasil + commit); jam 3–6; satu hal mengejutkan (mis. event berisi perintah ke tool, prosa Mandarin bertentangan dengan event).

## 5. Risiko
- LLM salah link prosa ke event → validasi ID + kamar di kode.
- Hasil LLM beda tiap request → temperature 0 + cache + state/prioritas dari kode.
- Render free tier tidur (cold start ~30–50 dtk) → sebut di README.
- API key jangan masuk repo (.env sudah di .gitignore; set di Render dashboard).
