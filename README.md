# GreenTrack 360 – Smart Tree Plantation, Drive & Tree Monitoring Platform

GreenTrack 360 is a full-stack web platform for creating and managing plantation drives, enabling volunteers to join drives, registering and monitoring tagged trees with chronological photo/health history and QR code passports, mapping sites with live GPS, estimating carbon sequestration, and exporting PDF & Excel reports.

---

## Project Architecture

```text
GreenTrack360_Tree_Registration_QR_Fix/
├── frontend/               # React + TypeScript + Vite + Tailwind CSS + Leaflet Live Map + QRCode (Vercel-ready)
├── backend/                # Python Flask REST API + MySQL + ReportLab PDF + OpenPyXL Excel + QR PNG generator
├── node_backend_reference/ # Node.js Express TypeScript API reference (used in AI Studio runtime)
├── database/
│   └── mysql_schema.sql    # Complete MySQL 8.0 schema, foreign keys, and ecological seed data
├── .env.example            # Environment variable template (no hardcoded secrets)
└── README.md               # Setup, API configuration & cloud deployment guide
```

---

## Roles & Features

- **Administrator (`admin`)**:
  - Claim or create Admin accounts (`/api/auth/create-admin`) and manage volunteers.
  - Create, edit, publish, cancel, or complete **Plantation Drives** with target trees, species, volunteer capacity, instructions, GPS coordinates, and drive photos.
  - View joined volunteers per drive, filter and inspect all volunteer tree records & survival updates across drives, edit/correct tree metadata, and track live `Total Trees Monitoring`, `Total Trees Planted`, `Total Trees Alive`, `Total Trees Dead`, and `Trees Needing Attention` metrics.
  - Generate PDF & Excel reports and archive them to Google Drive.
- **Volunteer (`volunteer`)**:
  - Register & sign in to browse published plantation drives, view full details/instructions, and join drives (prevents duplicate registrations and enforces capacity).
  - View live Tree Monitoring & Survival Statistics (`Joined Drives Stats` and `My Own Tree Stats`) and submit historical **Update Tree Survival Status** counts (`alive + dead + needs attention <= planted`).
  - Register newly planted trees under joined drives only (server-enforced authorization), upload tree photos, capture live GPS or enter coordinates manually, and submit chronological monitoring updates (`Healthy`, `Needs Attention`, `Not Surviving`) with notes and photos.
- **Public Tree QR Passport (`/?tree=<tree_uid>`)**:
  - Every tree gets a unique `tree_uid` and scannable QR code opening `/?tree=<tree_uid>` with live Tree ID, name, species, scientific name, planting date, drive, GPS, latest condition, photographs, full monitoring history, and Google Maps link.

---

## 1. MySQL Database Setup Instructions

1. Install **MySQL 8.0+** locally or provision a cloud MySQL database (**Aiven**, **Railway**, **AWS RDS**, or **DigitalOcean Managed MySQL**).
2. Import the schema and seed data:
   ```bash
   mysql -u root -p < database/mysql_schema.sql
   ```
3. Verify all core tables exist in `greentrack360`:
   - `roles`, `users`, `locations`
   - `Plantation_Drives`, `Volunteer_Registrations`
   - `Trees`, `Tree_Monitoring_Records`, `Tree_Photos`, `Drive_Survival_Reports`
   - `plantation_records`, `photos`, `feedback`, `reports`

---

## 2. Backend Setup Instructions (Python Flask)

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example .env
```

Edit `backend/.env`:
```env
MYSQL_HOST=your-mysql-host
MYSQL_PORT=3306
MYSQL_USER=your-mysql-user
MYSQL_PASSWORD=your-mysql-password
MYSQL_DATABASE=greentrack360
JWT_SECRET=replace-with-a-64-char-random-secret
FRONTEND_URL=https://your-vercel-app.vercel.app
```

Run the Flask server:
```bash
python app.py
# Or production WSGI:
gunicorn -w 4 -b 0.0.0.0:5000 app:app
```

---

## 3. Frontend Setup Instructions (React + Vite)

```bash
cd frontend
npm install
```

Create `frontend/.env.local`:
```env
VITE_API_BASE_URL=http://localhost:5000
VITE_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
```

Run locally:
```bash
npm run dev
```

---

## 4. Google Maps & Live GPS

- Interactive plantation site markers render via Leaflet + OpenStreetMap, support HTML5 Browser Geolocation (`Capture Live GPS`), and provide **View on Google Maps** and **Get Directions** buttons for every drive, site, and public Tree QR page.

---

## 5. Google Drive API Setup (Optional Report Sync)

1. In Google Cloud Console, enable **Google Drive API** and configure an **OAuth 2.0 Web Client ID** with `https://www.googleapis.com/auth/drive.file`.
2. Add your frontend origins (`http://localhost:5173` and your Vercel domain) and set `VITE_GOOGLE_CLIENT_ID`.
3. In **Reports**, click **Upload PDF to Google Drive** or **Upload Excel to Google Drive** to store drive-wise files and persist Google Drive links in MySQL.

---

## 6. Cloud Deployment (Vercel + Flask + Hosted MySQL)

1. **Hosted MySQL**: Run `database/mysql_schema.sql` on your hosted MySQL instance.
2. **Backend (Render / Railway)**: Deploy `backend/` with `gunicorn -w 4 -b 0.0.0.0:$PORT app:app`.
3. **Frontend (Vercel)**: Deploy `frontend/` with `VITE_API_BASE_URL` pointing to your deployed backend URL.
