# Tunebox auf Vercel — Industriestandard Google OAuth Setup (Dauerhaft eingeloggt)

Tunebox nutzt auf Vercel ein sicheres **Backend-for-Frontend (BFF)** unter `/api/auth/*`:
- OAuth 2.0 **Authorization Code Flow + PKCE (S256)**
- Verschlüsseltes **`HttpOnly; Secure; SameSite=Lax`-Cookie** (`AES-256-GCM`), das das Google **Refresh-Token** sicher aufbewahrt (für JavaScript im Browser nicht auslesbar)
- Automatische stille Access-Token-Erneuerung im Hintergrund (90 Tage gleitende Session ohne ständiges Neuanmelden)
- Kein Eingabefeld für eine Client-ID — jede Person meldet sich einfach mit ihrem eigenen Google-Konto per Klick auf **„Mit Google anmelden“** an.

---

## 1. Google Cloud Console einrichten

1. Öffne die [Google Cloud Console](https://console.cloud.google.com/) und wähle dein Projekt.
2. Stelle sicher, dass unter **APIs & Dienste → Aktivierte APIs** die **Google Drive API** aktiviert ist.
3. Öffne **APIs & Dienste → Anmeldedaten** und wähle deinen OAuth-2.0-Client vom Typ **Webanwendung** (oder lege einen neuen an).
4. Trage unter **Autorisierte Weiterleitungs-URIs** (`Authorized redirect URIs`) exakt deine Vercel-Callback-URL ein:
   - `https://<dein-vercel-projekt>.vercel.app/api/auth/callback`
   - Optional für lokale Vercel-Tests (`vercel dev`): `http://localhost:3000/api/auth/callback`
5. (Optional für reine SPA-Kompatibilität): Unter **Autorisierte JavaScript-Quellen** `https://<dein-vercel-projekt>.vercel.app` hinterlegen.
6. Notiere dir **Client-ID** (`...apps.googleusercontent.com`) und **Clientschlüssel** (`Client Secret`).

### Wichtig für dauerhafte Logins & fremde Google-Konten:
- Gehe zu **APIs & Dienste → OAuth-Zustimmungsbildschirm** (`OAuth consent screen` / `Google Auth Platform → Zielgruppe`).
- Im Status **„Tests“ (`Testing`)** lässt Google Refresh-Tokens **nach 7 Tagen automatisch ablaufen** und erlaubt nur explizit eingetragene Testnutzer.
- Klicke auf **„App veröffentlichen“ (`Publish App` / `In Production`)**, damit sich **jeder** mit seinem Google-Konto anmelden kann und Refresh-Tokens **dauerhaft gültig** bleiben (kein 7-Tage-Ablauf).
  - *Hinweis zur Google-Verifizierung:* Da `https://www.googleapis.com/auth/drive` ein sensitiver Scope ist, erscheint für fremde Nutzer vor einer offiziellen Google-App-Verifizierung ggf. einmalig ein „App nicht verifiziert → Erweitert → Weiter zu Tunebox“-Hinweis; technisch funktionieren Login & lange Sessions trotzdem sofort.

---

## 2. Vercel-Projekt verknüpfen & Environment Variables setzen

1. Verknüpfe dein GitHub-Repository in [Vercel](https://vercel.com/) (`Add New → Project → Tunebox`). Vercel erkennt durch `vercel.json` automatisch das Vite-Frontend und die `/api/auth/*` Serverless Functions.
2. Öffne in Vercel **Project Settings → Environment Variables** und lege folgende 3 Variablen für **Production** (und optional **Preview**) an:
   - `GOOGLE_CLIENT_ID` = deine Client-ID (`...apps.googleusercontent.com`)
   - `GOOGLE_CLIENT_SECRET` = dein Clientschlüssel
   - `SESSION_SECRET` = langer Zufallsschlüssel (mind. 32 Zeichen, z. B. via `openssl rand -hex 32` generiert)
3. Starte ein **Redeploy** (oder pushe auf `main`), damit die Environment Variables aktiv sind.

---

## 3. GitHub Pages Hinweis

Wenn in `.github/workflows/deploy.yml` noch GitHub Pages aktiv ist, stört das Vercel nicht. Für produktive Nutzung empfehlen wir ausschließlich die Vercel-URL, da GitHub Pages rein statisch ist und kein sicheres Refresh-Token-Backend ausführen kann.
