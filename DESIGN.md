# Arah desain ERP PT. MDA Amanah Sejahtera

## Arah

Ruang kerja dokumen untuk staf kantor: admin sales, purchasing, finance, dan direktur. Orang membuka aplikasi ini berjam-jam untuk mencari dokumen, membandingkan angka, dan memindahkan dokumen ke tahap berikutnya. Pola kerjanya mengikuti ERP yang sudah dikenal orang (Odoo): peluncur aplikasi, satu bilah kendali di atas setiap daftar, lembar dokumen dengan panah tahap, dan riwayat di sampingnya. Identitasnya tetap milik MDA: merah perusahaan, netral baja, dan rusuk sisi kontainer.

Dial: ENERGY 2, RHYTHM 2, MOTION 1. Data padat perlu tenang, tetapi tidak boleh datar.

## Keputusan

| Hal | Pilihan | Alasan |
| --- | --- | --- |
| Tema | Terang saja | Dokumen keuangan dibaca lama dan sering dicocokkan dengan kertas. |
| Netral | Abu baja dingin `#F3F5F7` sampai `#1D2530` | Warna pelat dan bengkel; membuat merah MDA terlihat tanpa perlu dipakai banyak. |
| Merah MDA `#C52630` | Hanya tombol utama dan tanda merek | Satu layar satu tombol merah, supaya langkah berikutnya selalu jelas. |
| Biru kontainer `#1F5A96` | Tautan, fokus, baris terpilih, tahap aktif | Memisahkan "bisa diklik" dari "ini peringatan", yang dulu sama-sama merah. |
| Warna status | Lima nada: netral, biru, hijau, kuning, merah | Satu arti satu warna di seluruh aplikasi, selalu ditemani teks. |
| Warna modul | Cat kontainer, hanya di ubin aplikasi | Penanda arah untuk sembilan modul. Tidak dipakai untuk teks atau status. |
| Warna grafik | Biru `#1F5A96` lalu jingga `#D9621B` | Terbaca berbeda juga oleh orang buta warna. Paling banyak dua seri, satu sumbu. |
| Rusuk kontainer | Garis tegak tipis pada ubin aplikasi dan panel masuk | Motif milik bisnisnya sendiri, tidak dipakai di layar kerja. |
| Huruf | Plus Jakarta Sans | Digambar untuk Jakarta, hangat, dan lebar angkanya tetap sama saat tebal (diukur: 240/240). |
| Ikon | Garis tipis, hanya untuk aksi, jenis isi, dan modul | Membantu menemukan tombol yang sama di setiap halaman. Selalu ditemani teks atau nama untuk pembaca layar. |
| Angka | Tabular di semua kolom | Digit sejajar sehingga nominal bisa dibandingkan dengan mata. |
| Ukuran teks | 14 px isi, 13 px daftar, 12 px label | Padat seperti ERP, masih nyaman di laptop 14 inci. |
| Sudut | 6 kontrol, 10 lembar, 14 ubin aplikasi | Tiga tingkat; bentuk pil hanya untuk status. |
| Bayangan | Menu, dialog, dan kartu kanban yang disentuh | Bayangan berarti "melayang", bukan hiasan. |
| Gerak | 120 sampai 180 ms, hanya untuk umpan balik | Tidak ada animasi saat masuk halaman. |
| Navigasi | Bilah atas per aplikasi, tanpa sidebar | Memberi 238 px kembali untuk tabel, dan menu selalu sesuai modul yang dibuka. |
| Daftar | Baris 40 px selebar layar, kolom pertama tetap di tempat | Dari 4 menjadi belasan dokumen per layar, dan nomornya tidak hilang saat tabel digeser. |
| Aksi baris | Menu di ujung baris | Tombol hapus tidak lagi berjejer di setiap baris. |
| Papan | Lajur 236 sampai 320 px; tampilan pertama hanya di pipeline | Pipeline dibaca per tahap. Dokumen lain dibaca per nomor, jadi daftarnya yang tampil dulu. |
| Formulir | Label di kiri, garis bawah tipis, lembar putih | Terbaca seperti dokumen, bukan tumpukan kotak. |
| Menyimpan | Tombol Simpan muncul setelah ada yang berubah; Ctrl+S juga menyimpan | Dokumen yang hanya dibuka tidak menawarkan apa-apa, dan Enter tidak menyimpan tanpa sengaja. |
| Peran | Yang hanya boleh melihat mendapat lembar baca | Tidak ada tombol mati; alasannya tertulis bila sebuah halaman di luar perannya. |
| Ponsel | Daftar menjadi kartu, formulir satu kolom | Dipakai di gudang dan lokasi proyek. |
| Layar sentuh | Target 44 px, juga di tablet | Yang menentukan jari atau tetikus, bukan lebar layar. Teksnya tetap di baris yang sama; hanya bidang sentuhnya yang membesar. |

## Istilah

Seluruh antarmuka dan PDF berbahasa Inggris (sejak 28 Des 2026). Jangan menambah teks layar berbahasa Indonesia. Pengecualian di PDF atas permintaan pemilik: surat BASTP, serta judul KWITANSI dan nilai terbilang pada kwitansi.

| Di kantor | Di aplikasi |
|---|---|
| Penawaran | Quotation |
| Surat jalan | Delivery order |
| Kwitansi (uang dari pelanggan) | Receipt |
| Pembayaran ke vendor | Vendor payment |
| Tagihan vendor | Vendor bill |
| Penerimaan barang | Goods receipt |
| Permintaan harga | Price inquiry |
| Hutang kirim | Back order |
| SPK | Work order |
| BAST proyek | Handover |
| BASTP pekerjaan jasa | BASTP |
| Surat Perintah Mulai Kerja | SPMK |
| Faktur pajak | Tax invoice |
| Bukti potong | Withholding slip |
| DPP | Tax base |
| Permintaan pembelian | Purchase Request |
| Pengeluaran barang (GI) | Goods issue |
| Retur atau klaim ke vendor | Vendor claim |
| Izin lewat tahap terkunci | Exception |

Pengecualian bahasa: surat BASTP dicetak dalam bahasa Indonesia karena ditandatangani pelanggan sebagai berita acara resmi.

Tetap seperti aslinya: PPN, PPh 23, NPWP, DP, PIC, BOM, RFQ, Coretax, SPT Masa, e-Bupot. Angka memakai format Indonesia tanpa angka di belakang koma (Rp 1.526.532.785); kotak ringkasan menyingkat mulai 100 juta (Rp 1.527 mn). Nilai sen dari PPN tetap tersimpan di database, hanya tidak ditampilkan, tanggal berbentuk 28 Dec 2026. Tombol batal di dialog bernama "Go back", supaya tidak tertukar dengan membatalkan dokumen. Kata cari di menu dan judul kolom impor berbahasa Indonesia tetap dikenali.

## Alur bisnis

Mengikuti "Proses Bisnis PT MDA Amanah Sejahtera" (29 Des 2026). Aturannya di `lib/flow.ts`, pemeriksaannya di `lib/flow-gate.ts`.

| Tahap | Terbuka bila |
|---|---|
| Konfirmasi Sales Order | Ada quotation |
| Pengeluaran barang | Barang tersedia di gudang (proyek fabrikasi dan jasa bebas) |
| Invoice | Semua barang terkirim dan surat jalan ditandatangani pelanggan (kecuali order yang ditagih di muka, lihat di bawah) |
| Invoice pekerjaan jasa | BASTP ditandatangani pelanggan. Berlaku bila semua baris order bertipe Service; order campuran tetap memakai surat jalan |
| Surat jalan order CBD atau ber-DP | Invoice CBD lunas, atau invoice DP lunas |
| Pengiriman PO ke vendor | Ada Purchase Request; mulai Rp 10 juta juga perlu persetujuan Owner |
| Penerimaan pembayaran | Pelanggan sudah mengonfirmasi invoice |

- Hanya dokumen dengan `flow` terisi yang terkena. Dokumen lama (`flow` kosong) tidak pernah terkunci.
- Order lama yang ditagih sebelum barangnya dibeli tetap muncul di daftar beli Procurement (`lib/orders-to-buy.ts`) sampai ada PO vendor, ditandai "Invoiced, not bought yet".
- Owner dan Admin bisa membuka satu tahap dengan alasan tertulis. Alasannya tersimpan di `stage_exceptions` dan terlihat di dokumen.
- Warehouse memegang stok, Purchase Request, goods receipt, dan goods issue. Purchasing memegang vendor dan PO. Sales membuat invoice, Finance mengisi faktur pajak dan pembayaran.
- Cara menagih dipilih di Sales Order (`billing`, hitungannya di `lib/billing.ts`): "After delivery" satu invoice setelah barang diterima; "Cash before delivery" satu invoice sebelum surat jalan; "Down payment and progress" beberapa invoice (DP, termin, pelunasan).
- Invoice DP dan termin tidak boleh menghabiskan nilai order. Sisanya selalu lewat "Final invoice", yang memuat semua barang dikurangi invoice sebelumnya dan mengikuti aturan tanda tangan. PPN dihitung per invoice dari nilainya sendiri.
- DP dan termin dicatat di akun 2300 Customer Deposits, lalu pindah ke pendapatan saat final invoice.
- BASTP punya urutan nomor sendiri, 012/MDA-HO/BASTP/XII/2026 dan seterusnya. Satu order jasa punya satu BASTP aktif. SPMK dicatat di order, ikut tercetak di BASTP, dan tidak mengunci apa pun.
- Barang yang ditolak saat diterima menjadi vendor claim dan tidak menambah stok.

## Potongan yang dipakai ulang

Halaman baru dirakit dari potongan ini, supaya semuanya berperilaku sama.

- `lib/navigation.ts`: satu sumber menu untuk bilah atas, peluncur, beranda, dan pencarian.
- `components/shell/`: bilah atas, peluncur aplikasi, pencarian Ctrl+K, penjaga isian yang belum disimpan.
- `components/data-view/`: semua halaman daftar. Satu susunan kolom menghasilkan tabel, kartu ponsel, papan, jumlah, dan file Excel.
- `components/record/`: semua halaman dokumen dan formulir, beserta panah tahap, baris barang, persetujuan, lampiran, dan riwayat.
- `components/work.tsx`, `components/link-list.tsx`: halaman kerja per modul dan daftar tautan.
- `components/stat.tsx`, `components/report-table.tsx`, `components/chart/`: ubin angka, tabel laporan, dan grafik. Setiap grafik punya tabel dengan angka yang sama.
- `components/import-kit.tsx`: tahap impor file Excel.
- `components/pickers.tsx`, `components/ui/`: kotak pilihan, tab, dialog, menu, tombol, status, dan keadaan kosong, memuat, serta gagal.
- `components/permissions.tsx`: hak lihat dan ubah menurut peran. Kerangka halaman statis; identitas diambil di peramban dari `/api/me`, sehingga berpindah halaman tidak menunggu server.
- `lib/records.ts`, `lib/use-record-form.ts`: pengambilan data dan penyimpanan dokumen.
- `lib/labels.ts`, `lib/status.ts`, `lib/people.ts`: kata, status, dan nama orang yang ditampilkan.
- `lib/due.ts`: hitungan hari menurut kalender Jakarta. Jatuh tempo dihitung terlambat mulai keesokan harinya.
- `lib/document-number.ts`: nomor dokumen, selalu satu di atas nomor tertinggi yang tercatat. Invoice, surat jalan, dan quotation meneruskan nomor kertas PT MDA dan tidak kembali ke 1 pada Januari. Kwitansi memakai nomor invoicenya; cicilan ditambah urutan (062-1, 062-2).
- `lib/validity.ts`: pesan isian wajib dalam bahasa Inggris, apa pun bahasa perambannya.
- `app/styles/`: token dan gaya, dipisah per potongan. Ukuran sentuh ada di `@media (max-width: 767px), (pointer: coarse)`.
