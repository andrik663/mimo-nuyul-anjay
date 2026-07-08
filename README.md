# Tools Nuyul Mimo 

Jadi setiap register akun di Xiaomi, kalau hoki dapet balance $0.72 per akun. Nah itu bisa di tuyul pake script ini, ntar tumpuk aja di 9router dan tadaa AI gratis.

Yang bisa didapatin cuma Mimo V2.5 Pro dan Mimo V2.5 saja, itupun bukan omni jadi image search terus web search gak ada fiturnya. BIkin MCP sendiri aja atau gk delegasikan ke gemini flash biar enak.

Overall kalau untuk pemakaian pribadi aman kok, Target aja bikin 45 akun itu kalau pemakaian normal bisa buat 1 bulan. Kalau pemakaian serius saranku 100 akun, yang pastinya bakal pegel captcha satu satu hahaha.


> ⚠️ **Proof of Concept** — Ini masih POC, bisa dikembangin lagi kalau mau diseriusin. Fitur yang bisa ditambah: auto CAPTCHA solver, proxy rotation, multi-threading, dll.

## Alur

```
Register Akun                          Cek Balance
─────────────                          ───────────
1. Buka temp email (AnonymMail)        1. Baca file accounts JSON
2. Daftar akun MiMo                    2. Kirim ke API batch (max 45)
3. Solve CAPTCHA (manual)              3. Tunggu hasil
4. Verifikasi via email                4. Simpan ke /done/ per batch
5. Ambil cookies & balance
6. Simpan ke output/accounts-N.json
```

## Install

```bash
git clone <repo-url>
cd mimo-account-checker
npm install
npx playwright install chromium
cp .env.example .env
```

Edit `.env` dan isi password default:

```env
DEFAULT_PASSWORD=your_password_here
API_BASE_URL=https://apikey.jimixz.tech
```

## Cara Pakai

### Register 10 akun

```bash
npm run register -- --count 10
```

Browser akan terbuka. Saat CAPTCHA muncul, solve manual di browser lalu pencet Button Click to Continue

### Cek balance

```bash
# Cepat — cuma lihat hasil, ga simpan
npm run check-balance -- --check output/accounts-1.json

# Lengkap — simpan ke folder /done/
npm run check-balance -- output/accounts-1.json
```

### Lihat hasil

```
done/
├── stats.json                    ← statistik global
├── batch_1/
│   ├── success-with-balance.json ← akun ada balance
│   ├── success-no-balance.json   ← akun balance 0
│   ├── failed.json               ← akun gagal
│   └── stats.json                ← statistik batch
```

## Commands Lain

| Command | Fungsi |
|---------|--------|
| `npm run register` | Register akun (loop terus) |
| `npm run register -- --count 10` | Register 10 akun |
| `npm run register -- --headless` | Tanpa browser window |
| `npm run check-balance -- <file>` | Cek balance, simpan ke `/done/` |
| `npm run check-balance -- --check <file>` | Cek balance, tampil doang |

## Output

```
output/
├── accounts-1.json     ← hasil register (per 45 akun)
├── accounts-2.json
└── logs/               ← screenshot & trace per akun
```

## License

MIT
