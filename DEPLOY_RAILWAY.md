# Railway Deployment untuk Gamba Listener

## 📋 Langkah Deploy ke Railway.app

### 1. Persiapan (Local)
```bash
cd c:\Users\ASUS\Downloads\GAMBA\GambaClaimer
git init
git add .
git commit -m "Initial commit"
```

### 2. Deploy ke Railway
1. Buka https://railway.app/
2. Sign up / Login (pakai GitHub recommended)
3. Klik **"New Project"**
4. Pilih **"Deploy from GitHub repo"**
5. Authorize Railway ke GitHub Anda
6. Push code ke GitHub dulu:
   ```bash
   # Buat repo baru di GitHub (private!)
   git remote add origin https://github.com/USERNAME/gamba-listener.git
   git branch -M main
   git push -u origin main
   ```
7. Pilih repo `gamba-listener` di Railway
8. Railway akan auto-detect Node.js dan deploy

### 3. Set Environment Variables (di Railway Dashboard)
Klik project → **Variables** → Add:
- Key: `DISCORD_TOKEN`
- Value: (paste token Discord Anda dari token.txt)

### 4. Get WebSocket URL
Setelah deploy selesai:
1. Klik **"Settings"** → **"Networking"**
2. Klik **"Generate Domain"**
3. Copy URL (contoh: `gamba-listener-production.up.railway.app`)

### 5. Update Extension
Edit `background.js`:
```javascript
// Ganti ini:
const WS_URL = 'ws://localhost:8080';

// Jadi ini (pakai wss:// untuk HTTPS):
const WS_URL = 'wss://gamba-listener-production.up.railway.app';
```

### 6. Reload Extension
- `chrome://extensions` → Reload
- Buka tab Gamba
- Check console extension, harusnya connect ✅

## 🔧 Troubleshooting
- **Connection timeout**: Pastikan Railway domain sudah generate
- **Discord not connecting**: Set environment variable `DISCORD_TOKEN` di Railway
- **Extension not connecting**: Pastikan URL pakai `wss://` bukan `ws://`

## 💰 Free Tier Limits
- **500 execution hours/month** (±20 hari continuous)
- Setelah habis, perlu upgrade ($5/bulan)

## 📊 Monitor
Railway Dashboard → Logs (real-time)
