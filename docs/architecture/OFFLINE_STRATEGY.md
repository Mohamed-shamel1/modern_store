# Offline-First Operation & Runtime Storage Strategy (`OFFLINE_STRATEGY.md`)

## 1. Zero-Internet Guarantee

Modern Store ERP V1 operates on a single Windows computer in an industrial retail/workshop setting where internet connectivity may be completely absent for weeks or months.

**Mandatory Offline Invariants:**

1. **Zero External Network Calls at Runtime:**
   - No Google Fonts CDN — Cairo WOFF2 weights (`400`, `500`, `600`, `700`) are bundled directly inside `apps/frontend` (`@fontsource/cairo`) and `apps/frontend/public/fonts/cairo/`.
   - No external icon CDNs — all icons come from bundled `lucide-react` SVGs.
   - No external Swagger assets — `swagger-ui-express` serves local static bundles.
   - Electron enforces a strict `Content-Security-Policy` blocking any connection outside `'self'` and `127.0.0.1`.
2. **TanStack Query Offline Loopback Configuration (`networkMode: 'always'`):**
   - Browsers and Chromium set `navigator.onLine = false` when no Wi-Fi/Ethernet gateway exists.
   - By default, TanStack Query pauses queries and mutations when `navigator.onLine === false`, which would freeze a localhost app!
   - `apps/frontend/src/lib/query-client.ts` explicitly sets `networkMode: 'always'` on both queries and mutations so loopback requests to `http://127.0.0.1:4100/api/v1` execute without interruption when offline.
3. **Offline Payment Recording:**
   - Cash (`نقدي`), Vodafone Cash (`فودافون كاش`), InstaPay (`إنستا باي`), and Credit (`آجل`) entries record operational treasury/receivable movements locally (with optional reference/transfer note) without requiring any external banking API.
4. **Local Document & Print Generation:**
   - 80mm thermal receipts, maintenance intake receipts, physical device identification labels (`MNT-`), A4 PDF reports, and `.xlsx` spreadsheets (ExcelJS) are rendered and exported 100% locally on the machine.

---

## 2. Persistent Runtime Storage Architecture

Production user data is **strictly separated** from both the Git repository and the Electron installation folder (`C:\Program Files\Modern Store ERP\`).

### Production Directory Layout (`%LOCALAPPDATA%\ModernStoreERP\runtime-data\`)

```text
%LOCALAPPDATA%\ModernStoreERP\runtime-data\
├── product-images\            # Merchant-uploaded SKU photographs (content-hashed / UUID filenames)
├── customer-devices\          # Maintenance intake & post-repair device photographs
├── maintenance-attachments\   # Supporting workshop notes or scanned receipts
├── generated-documents\       # Exported PDFs and Excel reports
├── settings\                  # Local printer profile, shop header config, backup schedule metadata
├── logs\                      # Rotating structured backend & desktop diagnostic logs
└── backups\                   # Local encrypted full backup archives (.msebkp) + manifest checksums
```

### Upgrade & Uninstallation Safety Rules (`FR-UPD-01`)

1. `electron-builder` NSIS configuration sets `"deleteAppDataOnUninstall": false` so uninstalling or reinstalling the application binary **never erases** `%LOCALAPPDATA%\ModernStoreERP\runtime-data` or the PostgreSQL data cluster.
2. Before any version upgrade applies `prisma migrate deploy`, the updater triggers a **mandatory verified encrypted full backup** (PostgreSQL dump + runtime media + config manifest). If the backup or migration health check fails, the upgrade halts safely with clear Arabic recovery instructions.
