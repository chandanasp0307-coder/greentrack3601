import json
import os
import zipfile

ROOT = os.getcwd()
PUBLIC_DIR = os.path.join(ROOT, "public")
os.makedirs(PUBLIC_DIR, exist_ok=True)
ZIP_PATH = os.path.join(PUBLIC_DIR, "GreenTrack360_Remove_Personal_Carbon_Offset.zip")
for old_name in [
    "GreenTrack360_Complete_FullStack.zip",
    "GreenTrack360_Updated_Plantation_Drive_Tree_Monitoring.zip",
    "GreenTrack360_Volunteer_Tree_Monitoring_Final.zip",
    "GreenTrack360_Tree_Registration_QR_Fix.zip",
    "GreenTrack360_Complete_With_Carbon_Offset.zip",
]:
    old_path = os.path.join(PUBLIC_DIR, old_name)
    if os.path.exists(old_path):
        os.remove(old_path)

frontend_pkg = {
    "name": "greentrack360-frontend",
    "private": True,
    "version": "2.0.0",
    "type": "module",
    "scripts": {
        "dev": "vite",
        "build": "vite build",
        "preview": "vite preview",
        "lint": "tsc --noEmit",
    },
    "dependencies": {
        "lucide-react": "^0.546.0",
        "leaflet": "^1.9.4",
        "qrcode": "^1.5.4",
        "react": "^19.0.1",
        "react-dom": "^19.0.1",
    },
    "devDependencies": {
        "@tailwindcss/vite": "^4.3.3",
        "@types/leaflet": "^1.9.16",
        "@types/qrcode": "^1.5.6",
        "@types/react": "^19.3.0",
        "@types/react-dom": "^19.3.0",
        "@vitejs/plugin-react": "^6.1.1",
        "tailwindcss": "^4.3.3",
        "typescript": "^5.8.0",
        "vite": "^6.2.0",
    },
}

vercel_cfg = {"rewrites": [{"source": "/((?!api/|uploads/).*)", "destination": "/index.html"}]}

with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
    # Database
    zf.write(os.path.join(ROOT, "database", "mysql_schema.sql"), "database/mysql_schema.sql")

    # Python Flask Backend
    zf.write(os.path.join(ROOT, "backend_flask", "app.py"), "backend/app.py")
    zf.write(os.path.join(ROOT, "backend_flask", "requirements.txt"), "backend/requirements.txt")
    zf.write(os.path.join(ROOT, ".env.example"), "backend/.env.example")

    # Node/Express Alternative Reference
    zf.write(os.path.join(ROOT, "server.ts"), "node_backend_reference/server.ts")
    zf.write(os.path.join(ROOT, "server", "db.ts"), "node_backend_reference/db.ts")
    zf.write(os.path.join(ROOT, "server", "reports.ts"), "node_backend_reference/reports.ts")

    # Frontend (Vercel-ready)
    zf.writestr("frontend/package.json", json.dumps(frontend_pkg, indent=2))
    zf.writestr("frontend/vercel.json", json.dumps(vercel_cfg, indent=2))
    zf.write(os.path.join(ROOT, "index.html"), "frontend/index.html")
    zf.write(os.path.join(ROOT, "tsconfig.json"), "frontend/tsconfig.json")
    zf.write(os.path.join(ROOT, "vite.config.ts"), "frontend/vite.config.ts")

    with open(os.path.join(ROOT, "src", "api.ts"), "r", encoding="utf-8") as f:
        api_ts = f.read().replace(
            "const res = await fetch(path, {",
            "const base = (import.meta as any).env?.VITE_API_BASE_URL || '';\n  const url = path.startsWith('http') ? path : `${base}${path}`;\n  const res = await fetch(url, {",
        )
    zf.writestr("frontend/src/api.ts", api_ts)

    src_root = os.path.join(ROOT, "src")
    for dirpath, _, filenames in os.walk(src_root):
        for fname in filenames:
            full_path = os.path.join(dirpath, fname)
            rel_path = os.path.relpath(full_path, src_root).replace("\\", "/")
            if rel_path == "api.ts":
                continue
            zf.write(full_path, f"frontend/src/{rel_path}")

    # Root docs & env
    zf.write(os.path.join(ROOT, ".env.example"), ".env.example")
    zf.write(os.path.join(ROOT, "README.md"), "README.md")

# Verify archive integrity
with zipfile.ZipFile(ZIP_PATH, "r") as zf:
    bad = zf.testzip()
    if bad is not None:
        raise RuntimeError(f"Corrupted ZIP entry: {bad}")
    names = zf.namelist()
    print(f"Created {ZIP_PATH} ({os.path.getsize(ZIP_PATH)} bytes, {len(names)} files)")
