# Tunebox — Music Manager für Google Drive

Eine moderne, kontrastreiche Web-App als Alternative zu Boombox.io — direkt auf deinem eigenen **Google Drive** Account (inklusive sofort spielbarem **Studio-Demo-Modus** zum Ausprobieren ohne Setup).

## Funktionen (v1.0)

- **Google Drive als Backend**: Alle Ordner und Audio-Dateien liegen in einem dedizierten `Tunebox`-Ordner auf deinem Google Drive.
- **Einheitlicher Dateimanager (`Liste` & `Kacheln`)**: Ordner und Audio-Dateien gemeinsam in einer Ansicht, A–Z-Standardsortierung mit klickbaren Spaltenköpfen, Drag-and-Drop zum Verschieben/Sortieren, Umbenennen und Löschen (inkl. Rückgängig) sowie andockbarer linker Ordnerstruktur.
- **Versionsmanagement**: Google Drive Revisionen übersichtlich verwalten — neue Mix-Versionen hochladen (oder einfach per Drag-and-Drop auf einen Track ziehen), Versionen labeln/kommentieren, dauerhaft anheften (`keepForever`), direkt A/B im Browser anhören, wiederherstellen oder ältere Versionen löschen.
- **Zeitpunkt- & Abschnitts-Kommentare**: Native Google-Drive-Kommentare mit exakten Zeitstempeln (`[v3 · 0:42.0]`) oder markierten Bereichen (`[v3 · 0:55.0–1:12.0]`), direkter Bereichsauswahl in der Waveform, Sprung-Funktion, Endlos-Loop für Abschnitte und Erledigt-Status.
- **Key, BPM & Cover-Art**: Key und BPM werden direkt in `appProperties` der Audio-Datei gespeichert; Cover-Bilder werden quadratisch optimiert im ausgeblendeten Ordner `Tunebox/.Tunebox Covers` abgelegt und im Explorer, Player-Dock und Track-Inspector angezeigt.
- **Persistente Sitzung**: Aktiver Login (inklusive automatischer stiller Google-Token-Erneuerung bei gültiger Google-Session), zuletzt geöffneter Ordner, Sidebar-Status und Ansicht (`Liste`/`Kacheln`) bleiben über Seiten-Reloads hinweg erhalten.
- **Audio-Player**: Floating Player-Dock mit klick-/ziehbarer Waveform, Kommentar-Markern, Abschnitt-Loop, Playlist-Queue, Shuffle, Repeat und Tastaturkürzeln (`Leertaste`, `←`/`→`).

## Lokal starten

```bash
npm install
npm run dev
```

Öffne danach `http://localhost:5173`.

## Veröffentlichen / Hosting (Vercel, Netlify, Cloudflare Pages, GitHub Pages)

Tunebox ist eine reine statische Single-Page-Application (`npm run build` erzeugt das fertige `dist/`-Verzeichnis mit relativen Pfaden).

1. **Build erstellen**: `npm run build` (Output-Ordner: `dist`).
2. **Auf deinem Wunsch-Hoster deployen**:
   - **Vercel / Netlify / Cloudflare Pages**: Repository verbinden, Build Command `npm run build`, Output Directory `dist`.
   - **GitHub Pages**: Inhalt von `dist/` auf `gh-pages` oder über GitHub Actions deployen.
   - Optional die Environment-Variable `VITE_GOOGLE_CLIENT_ID` im Hosting-Dashboard hinterlegen (oder einfach direkt in Tunebox über die UI eingeben).
3. **Wichtig — Live-Domain in Google Cloud freigeben**:
   - Öffne in der [Google Cloud Console → Anmeldedaten](https://console.cloud.google.com/apis/credentials) deine **OAuth-Client-ID**.
   - Füge unter **Autorisierte JavaScript-Quellen** deine öffentliche Produktions-URL hinzu (z. B. `https://tunebox.deinname.vercel.app`).
   - Wenn andere Nutzer (nicht nur dein Test-Account) die Seite verwenden sollen, stelle unter **Zielgruppe** den Veröffentlichungsstatus von *Test* auf **Produktion**.
