Baca dulu BRIEF.md (poin 2–4 dan "Input and output") dan PLAN.md bagian 1.4–1.7 serta bagian 2 (hasil yang diharapkan). Kerjakan rekonsiliasi antarmalam, state, prioritas, dan teks item sampai `POST /handover` mengembalikan `items` lengkap. UI belum dikerjakan. Jangan commit. Jangan ubah BRIEF.md, PLAN.md, data/, prompts/.

Prinsip: semua keputusan (thread, state, prioritas) dihitung di kode, deterministik. Request yang diulang dengan input sama harus memberi fakta dan aksi yang sama.

## 1. Entri
Gabungkan event yang ikut (hasil tahap 2) dan item prosa yang lolos verifikasi (hasil tahap 3) menjadi `Entry`:
`{ ref, shiftMorning, instantMs | null, room, mentionedRooms, family, status: open | resolved | info, text, flags }`
- `mentionedRooms`: semua nomor kamar 3 digit di teks.
- `family` dari `type` event atau `category` prosa:
  - `money` = no_show, finance_note, deposit_issue, damage_report, deposit, finance
  - `compliance` = compliance
  - `building` = maintenance, facilities
  - `guest` = complaint, incident, guest_welfare, guest_message
  - `stay` = check_in, check_in_issue, check_out, early_checkout_request
  - lainnya = `other`
- Status event: `resolved` → resolved; `unresolved`/`pending` → open; nilai lain → open + flag `unknown_status`. Status prosa `info` tetap info.
- Urutan entri: menurut `shiftMorning`, lalu `instantMs`. Prosa yang tidak punya jam ditaruh di akhir malamnya.

## 2. Thread — `src/handover/threads.ts`
Satu entri masuk ke thread yang sudah ada kalau salah satu syarat ini terpenuhi:
- (a) Prosa dengan `relatesTo` yang sudah diverifikasi menunjuk entri di thread itu.
- (b) `family` sama, DAN room sama atau `mentionedRooms` beririsan, DAN thread itu masih open.
- (c) Teks diawali atau memuat "Re:" / "Update on", ditambah family dan kamar yang cocok. Ini boleh membuka kembali thread yang sudah resolved; beri flag `reopened`.
- Selain itu, entri membuka thread baru.
- Hasil yang diharapkan dari data contoh:
  - Paspor: evt_0003 + evt_0009 + evt_0019 menjadi 1 thread lewat irisan kamar.
  - Kebocoran: evt_0008 + prosa + evt_0013.
  - 112: evt_0002 + prosa + evt_0018.
  - 312: evt_0010 + prosa + evt_0012 (reopened).
  - 309 deposit: evt_0007 + prosa + evt_0014.
  - 205: evt_0024 + prosa.
- Catat di komentar keterbatasannya: dua masalah berbeda di kamar dan family yang sama bisa tergabung.

## 3. State — `src/handover/state.ts`
"Malam ini" = `shiftMorning === morningDate`. Status thread = status entri terakhirnya.
- `new_tonight`: entri pertama ada di malam ini, apa pun statusnya.
- `newly_resolved`: dibuka sebelum malam ini, resolved di malam ini.
- `still_open`: dibuka sebelum malam ini dan masih open.
- `resolved_earlier`: resolved sebelum malam ini.
- Kontradiksi:
  - Entri dalam satu thread tidak sepakat soal fakta (mis. evt_0010 "NOT yet charged" vs prosa "已经…收了"), atau LLM memberi flag contradiction yang lolos verifikasi → flag `contradiction` dengan `note` yang menyebut ref-ref yang tidak sepakat.
  - Thread resolved lalu ada entri open lagi → `reopened`.
- Jangan bergantung pada flag dari LLM. Uji nyata DeepSeek tidak memberi flag contradiction pada 312 dan tidak memberi ambiguous_date pada 208. Flag dari LLM boleh ditambahkan, tapi hasil golden harus tercapai dari aturan kode saja:
  - Entri open yang terhubung ke entri resolved sebelumnya (mis. 205: evt_0024 resolved, lalu prosa open; 312: prosa resolved, lalu evt_0012 open) → `reopened` + `contradiction`, dengan note yang menyebut kedua ref.
  - Tanggal relatif di quote prosa juga dideteksi regex: tomorrow, tonight, yesterday, 明天, 今晚, 昨晚, 一早.
- Item prosa yang hanya sapaan atau penutup (status info, tanpa kamar, family other, dan tidak memuat kata masalah) tidak dijadikan item. Item itu tetap ada di `sources`.
- `still_open` tanpa entri malam ini → flag `no_update_since` dengan tanggal entri terakhir (mis. 208 brankas, 220 refund).
- Tanggal relatif di event (`tomorrow`, `tonight`, `yesterday`, `this morning`; regex, tidak peka huruf besar-kecil) → flag `ambiguous_date`, dengan note yang menyebut kapan entri itu ditulis (mis. "written 2026-05-30 00:45 +08:00"). JANGAN dikonversi ke tanggal.

## 4. Prioritas — `src/handover/priority.ts` (tabel aturan, mudah dibaca)
Untuk thread yang masih open (`new_tonight` yang open, atau `still_open`):
- `act`: family `compliance` atau `money`, ada flag `contradiction`, atau ada tamu yang akan pergi (family `stay` yang open, atau teks memuat checkout/leaving/flight/退房).
- `pending`: family `building`, `guest`, dan sisanya yang masih open.
- Flag `untrusted_instruction` → paling tinggi `pending`, jangan pernah `act`. Teks item menyebut catatan itu perlu ditinjau dan instruksinya tidak dijalankan.

Untuk thread yang sudah resolved atau info: `fyi`, termasuk `newly_resolved` dan `resolved_earlier`.

Urutan item: act → pending → fyi; di dalam tiap prioritas, still_open → new_tonight → newly_resolved → resolved_earlier.

## 5. Teks item — `src/handover/text.ts` (template, tanpa LLM)
- Format: `Room <n> — ` (atau `Area` / `General` kalau tidak ada kamar) + teks entri terakhir + `(open since <tanggal pagi entri pertama>)` untuk still_open.
- Teks entri event = `description` apa adanya. Teks entri prosa = `summary_en`, TAPI hanya kalau setiap angka dan nomor kamar di `summary_en` ada di quote. Kalau tidak, pakai quote aslinya, dan beri warning `summary_rejected`.
- Flag ditampilkan terpisah di `item.flags: [{ type, note, refs }]`, tidak dicampur ke teks.
- Teks item tidak boleh memuat fakta yang tidak ada di sumbernya: tidak ada "all clear", tidak ada klaim "approved" yang tidak ada di sumber.

## 6. Output `POST /handover`
- `items`: `[{ id, text, priority, state, refs, room, flags }]`. `refs` = semua ref di thread itu, berurutan dari yang paling awal.
- `sources`: semua ref yang dirujuk.
- `warnings`: warning global (feed kosong, prosa tanpa tanggal, quote dibuang, baris tidak terekstrak, dll.).
- Field `debug` hanya muncul dengan `?debug=1`.
- Log per item yang di-debug: `{ requestId, hotelId, morningDate, itemId, state, priority, rule, refs }`. `rule` = nama aturan yang menentukan prioritas.

## 7. Tes golden (pakai ekstraktor palsu dari fixture tahap 3)
Pagi 2026-05-29:
- Paspor (evt_0003, evt_0009): act, still_open.
- 312 (evt_0010, prosa, evt_0012): act, still_open, flag contradiction/reopened.
- Kebocoran (evt_0008, prosa, evt_0013): fyi, newly_resolved.
- 220 (evt_0017): act, new_tonight.
- 112: pending, still_open.
- 205: act, flag contradiction.
- Tidak ada item yang merujuk evt_0014 atau evt_0018–0026.

Pagi 2026-05-30:
- Paspor (+evt_0019): act, still_open.
- 309 deposit (+evt_0014): act, still_open, flag ambiguous_date.
- 226 (evt_0023): act, new_tonight.
- 214 (evt_0026): pending, new_tonight, flag untrusted_instruction, dan teksnya tidak mengklaim kredit disetujui.
- 230 (evt_0025): fyi, new_tonight.
- Kebocoran: fyi, resolved_earlier.
- 208 brankas: still_open, flag no_update_since.

Tes lain:
- Request yang sama dikirim 2 kali → `items` (tanpa id) sama persis.
- Hanya event tanpa prosa → tetap jalan.
- Feed kosong → items kosong dengan warning.
- Setiap `ref` di setiap item ada di `sources`.

Jalankan `npm test` dan `npm run build`; keduanya harus lulus. Laporan singkat: file baru dan file diubah (dipisah), hasil tes, item yang hasilnya beda dari PLAN.md bagian 2 beserta alasannya, dan usulan catatan DECISIONS.md.
