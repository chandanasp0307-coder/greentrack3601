import io
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps

import bcrypt
import jwt
import mysql.connector
import qrcode
from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from werkzeug.utils import secure_filename

load_dotenv()

app = Flask(__name__)
CORS(
    app,
    origins=[os.getenv("FRONTEND_URL", "http://localhost:5173"), "*"],
    supports_credentials=False,
)

JWT_SECRET = os.getenv("JWT_SECRET") or secrets.token_hex(32)
UPLOAD_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "uploads"))
QR_UPLOAD_DIR = os.path.join(UPLOAD_DIR, "qr")
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(QR_UPLOAD_DIR, exist_ok=True)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
SPECIES_RATES = {
    "Neem": {"rateKg": 22, "scientific": "Azadirachta indica"},
    "Banyan": {"rateKg": 30, "scientific": "Ficus benghalensis"},
    "Teak": {"rateKg": 25, "scientific": "Tectona grandis"},
    "Mango": {"rateKg": 20, "scientific": "Mangifera indica"},
    "Bamboo": {"rateKg": 35, "scientific": "Bambusoideae"},
    "Arjun": {"rateKg": 24, "scientific": "Terminalia arjuna"},
    "Pongamia": {"rateKg": 21, "scientific": "Pongamia pinnata"},
}


def get_db():
    return mysql.connector.connect(
        host=os.getenv("MYSQL_HOST", "localhost"),
        port=int(os.getenv("MYSQL_PORT", "3306")),
        user=os.getenv("MYSQL_USER", "root"),
        password=os.getenv("MYSQL_PASSWORD", ""),
        database=os.getenv("MYSQL_DATABASE", "greentrack360"),
    )


def estimate_carbon_kg(record):
    rate = SPECIES_RATES.get(record["species"], {}).get("rateKg", 20)
    planted = datetime.strptime(str(record["planted_date"]), "%Y-%m-%d").date()
    years = max(0.25, (datetime.utcnow().date() - planted).days / 365.25)
    return round((float(record["healthy_count"]) + float(record["unhealthy_count"]) * 0.5) * rate * years)


CARBON_DISCLAIMER = (
    "Estimated annual CO2 offset based on configurable species/age assumptions for verified living (Healthy) trees only. "
    "This is an ecological estimate, not a certified carbon credit or verified carbon offset."
)


def derive_age_category(planting_date=None, explicit=None):
    if explicit in ("Sapling", "Young", "Mature"):
        return explicit
    if not planting_date:
        return "Sapling"
    try:
        planted = datetime.strptime(str(planting_date)[:10], "%Y-%m-%d").date()
        years = (datetime.utcnow().date() - planted).days / 365.25
        if years >= 5:
            return "Mature"
        if years >= 2:
            return "Young"
    except Exception:
        pass
    return "Sapling"


def resolve_absorption_rate(cur, species, age_category):
    cur.execute("SELECT species, age_category, annual_co2_kg, source, effective_date FROM Carbon_Absorption_Rates")
    rows = cur.fetchall()
    clean = str(species or "").strip().lower()
    for r in rows:
        if str(r["species"] or "").strip().lower() == clean and r["age_category"] == age_category:
            return {"annual_co2_kg": float(r["annual_co2_kg"]), "source": str(r["source"]), "effective_date": str(r["effective_date"])}
    for r in rows:
        if str(r["species"] or "").strip().lower() == clean and r["age_category"] == "Sapling":
            return {"annual_co2_kg": float(r["annual_co2_kg"]), "source": str(r["source"]), "effective_date": str(r["effective_date"])}
    for r in rows:
        if str(r["species"] or "").strip().lower() == "default" and r["age_category"] == age_category:
            return {"annual_co2_kg": float(r["annual_co2_kg"]), "source": str(r["source"]), "effective_date": str(r["effective_date"])}
    for r in rows:
        if str(r["species"] or "").strip().lower() == "default":
            return {"annual_co2_kg": float(r["annual_co2_kg"]), "source": str(r["source"]), "effective_date": str(r["effective_date"])}
    return {"annual_co2_kg": 10.0, "source": "IPCC Tier-1 Default Tropical/Subtropical Sapling Estimate", "effective_date": "2026-01-01"}


def record_carbon_history_snapshot(cur, trigger_event, tree_id=None, drive_id=None, user_id=None, notes=None):
    cur.execute(
        """SELECT
             COUNT(*) AS total_trees_planted,
             COALESCE(SUM(CASE WHEN latest_verified_condition = 'Healthy' THEN 1 ELSE 0 END), 0) AS alive_trees_count,
             COALESCE(SUM(CASE WHEN latest_verified_condition = 'Needs Attention' THEN 1 ELSE 0 END), 0) AS needs_attention_count,
             COALESCE(SUM(CASE WHEN latest_verified_condition = 'Not Surviving' THEN 1 ELSE 0 END), 0) AS not_surviving_count,
             COALESCE(SUM(CASE WHEN latest_verified_condition NOT IN ('Healthy', 'Needs Attention', 'Not Surviving') THEN 1 ELSE 0 END), 0) AS unverified_trees_count,
             COALESCE(SUM(estimated_annual_co2_kg), 0) AS estimated_annual_co2_kg
           FROM Tree_Carbon_Offset"""
    )
    agg = cur.fetchone() or {}
    co2_kg = round(float(agg.get("estimated_annual_co2_kg") or 0), 2)
    co2_tonnes = round(co2_kg / 1000.0, 4)
    cur.execute(
        """INSERT INTO Carbon_Offset_History
           (trigger_event, tree_id, drive_id, total_trees_planted, alive_trees_count, needs_attention_count, not_surviving_count, unverified_trees_count, estimated_annual_co2_kg, estimated_annual_co2_tonnes, recorded_by, notes)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (
            trigger_event,
            tree_id,
            drive_id,
            int(agg.get("total_trees_planted") or 0),
            int(agg.get("alive_trees_count") or 0),
            int(agg.get("needs_attention_count") or 0),
            int(agg.get("not_surviving_count") or 0),
            int(agg.get("unverified_trees_count") or 0),
            co2_kg,
            co2_tonnes,
            user_id,
            notes,
        ),
    )


def recalculate_tree_carbon_offset(cur, tree_id, trigger_event, user_id=None, skip_history=False, notes=None):
    cur.execute("SELECT * FROM Trees WHERE id=%s", (tree_id,))
    tree = cur.fetchone()
    if not tree:
        return
    cur.execute(
        """SELECT id, tree_condition, monitoring_date
           FROM Tree_Monitoring_Records
           WHERE tree_id=%s
           ORDER BY monitoring_date DESC, id DESC
           LIMIT 1""",
        (tree_id,),
    )
    latest_mon = cur.fetchone()
    latest_cond = str(latest_mon["tree_condition"]) if latest_mon else "Unverified"
    age_cat = derive_age_category(tree.get("planting_date"), tree.get("age_category"))
    rate = resolve_absorption_rate(cur, tree["species"], age_cat)
    est_kg = float(rate["annual_co2_kg"]) if latest_cond == "Healthy" else 0.0
    method = (
        f"Verified Healthy -> {rate['annual_co2_kg']} kg CO2/yr ({tree['species']} / {age_cat})"
        if latest_cond == "Healthy"
        else f"Excluded ({latest_cond}) -> 0 kg CO2/yr"
    )
    cur.execute("SELECT id FROM Tree_Carbon_Offset WHERE tree_id=%s", (tree_id,))
    existing = cur.fetchone()
    if existing:
        cur.execute(
            """UPDATE Tree_Carbon_Offset
               SET tree_uid=%s, drive_id=%s, species=%s, age_category=%s, latest_verified_condition=%s,
                   latest_monitoring_record_id=%s, latest_monitoring_date=%s, annual_co2_kg=%s,
                   estimated_annual_co2_kg=%s, rate_source=%s, calculation_method=%s, calculation_date=CURRENT_TIMESTAMP
               WHERE tree_id=%s""",
            (
                tree["tree_uid"],
                int(tree["drive_id"]),
                tree["species"],
                age_cat,
                latest_cond,
                int(latest_mon["id"]) if latest_mon else None,
                str(latest_mon["monitoring_date"]) if latest_mon else None,
                float(rate["annual_co2_kg"]),
                est_kg,
                rate["source"],
                method,
                tree_id,
            ),
        )
    else:
        cur.execute(
            """INSERT INTO Tree_Carbon_Offset
               (tree_id, tree_uid, drive_id, species, age_category, latest_verified_condition, latest_monitoring_record_id, latest_monitoring_date, annual_co2_kg, estimated_annual_co2_kg, rate_source, calculation_method)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (
                tree_id,
                tree["tree_uid"],
                int(tree["drive_id"]),
                tree["species"],
                age_cat,
                latest_cond,
                int(latest_mon["id"]) if latest_mon else None,
                str(latest_mon["monitoring_date"]) if latest_mon else None,
                float(rate["annual_co2_kg"]),
                est_kg,
                rate["source"],
                method,
            ),
        )
    if not skip_history:
        record_carbon_history_snapshot(
            cur,
            trigger_event,
            tree_id=tree_id,
            drive_id=int(tree["drive_id"]),
            user_id=user_id,
            notes=notes or f"{tree['tree_uid']} ({tree['species']}): {latest_cond} -> {est_kg} kg/yr",
        )


def recalculate_all_carbon_offsets(cur, trigger_event, user_id=None, notes=None):
    cur.execute("SELECT id FROM Trees ORDER BY id ASC")
    for row in cur.fetchall():
        recalculate_tree_carbon_offset(cur, int(row["id"]), trigger_event, user_id=user_id, skip_history=True)
    record_carbon_history_snapshot(cur, trigger_event, user_id=user_id, notes=notes)


def sign_token(user):
    payload = {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "role": user["role"],
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def current_user_optional():
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            return jwt.decode(auth[7:], JWT_SECRET, algorithms=["HS256"])
        except Exception:
            return None
    return None


def require_auth(roles=None):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = current_user_optional()
            if not user:
                return jsonify({"error": "Authentication required."}), 401
            if roles and user.get("role") not in roles:
                return jsonify({"error": f"Access denied. Required role: {' or '.join(roles)}."}), 403
            request.user = user
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def save_uploaded_file(file_storage):
    if not file_storage or not file_storage.filename:
        return None, None
    ext = os.path.splitext(secure_filename(file_storage.filename))[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError("Only JPG, PNG, and WebP images are allowed.")
    filename = f"{uuid.uuid4()}{ext}"
    target = os.path.abspath(os.path.join(UPLOAD_DIR, filename))
    if not target.startswith(UPLOAD_DIR + os.sep):
        raise ValueError("Invalid upload path.")
    file_storage.save(target)
    return f"/uploads/{filename}", target


def generate_tree_qr_png(tree_uid, target_url):
    safe_name = "".join(ch for ch in tree_uid if ch.isalnum() or ch in ("-", "_")) + ".png"
    target = os.path.abspath(os.path.join(QR_UPLOAD_DIR, safe_name))
    if not target.startswith(QR_UPLOAD_DIR + os.sep):
        raise ValueError("Invalid QR destination path.")
    qr = qrcode.QRCode(version=1, box_size=8, border=2)
    qr.add_data(target_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#14532d", back_color="#ffffff")
    img.save(target)
    return f"/uploads/qr/{safe_name}", target


def remove_file_quietly(path):
    if path and os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            pass


@app.get("/uploads/<path:filename>")
def serve_upload(filename):
    return send_from_directory(UPLOAD_DIR, filename)


@app.get("/api/health")
def health():
    try:
        conn = get_db()
        cur = conn.cursor(dictionary=True)
        cur.execute("SELECT COUNT(*) AS c FROM Trees")
        row = cur.fetchone()
        cur.close()
        conn.close()
        return jsonify({"status": "ok", "database": "mysql", "trees": row["c"]})
    except Exception as exc:
        return jsonify({"status": "error", "message": str(exc)}), 500


@app.get("/api/config/public")
def public_config():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'")
    admin_claimed = cur.fetchone()["c"] > 0
    cur.close()
    conn.close()
    google_client_id = os.getenv("VITE_GOOGLE_CLIENT_ID") or os.getenv("GOOGLE_CLIENT_ID", "")
    return jsonify(
        {
            "adminClaimed": admin_claimed,
            "bootstrapRequired": bool(os.getenv("ADMIN_BOOTSTRAP_PASSCODE")),
            "googleClientId": google_client_id,
            "driveConfigured": bool(google_client_id),
            "googleMapsApiKey": os.getenv("VITE_GOOGLE_MAPS_API_KEY", ""),
            "dbClient": "mysql",
        }
    )


@app.post("/api/auth/claim-admin")
def claim_admin():
    data = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'")
    if cur.fetchone()["c"] > 0:
        cur.close()
        conn.close()
        return jsonify({"error": "Admin already claimed."}), 409

    env_passcode = os.getenv("ADMIN_BOOTSTRAP_PASSCODE", "")
    if env_passcode and not secrets.compare_digest(str(data.get("passcode", "")), env_passcode):
        cur.close()
        conn.close()
        return jsonify({"error": "Invalid admin setup passcode."}), 403

    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    pw = str(data.get("password", ""))
    if not name or "@" not in email or len(pw) < 6:
        cur.close()
        conn.close()
        return jsonify({"error": "Valid name, email, and password (min 6 chars) are required."}), 400

    pw_hash = bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()
    cur.execute(
        "INSERT INTO users (name, email, password_hash, role, organization, status) VALUES (%s, %s, %s, 'admin', 'GreenTrack 360 HQ', 'active')",
        (name, email, pw_hash),
    )
    conn.commit()
    user = {"id": cur.lastrowid, "name": name, "email": email, "role": "admin"}
    cur.close()
    conn.close()
    return jsonify({"token": sign_token(user), "user": user}), 201


@app.post("/api/auth/create-admin")
def create_admin():
    data = request.get_json() or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    pw = str(data.get("password", ""))
    if not name or "@" not in email or len(pw) < 6:
        return jsonify({"error": "Valid name, email, and password (min 6 chars) are required."}), 400

    env_passcode = os.getenv("ADMIN_BOOTSTRAP_PASSCODE", "")
    if env_passcode:
        passcode_ok = bool(data.get("passcode") and secrets.compare_digest(str(data.get("passcode")), env_passcode))
        if not passcode_ok:
            return jsonify({"error": "Invalid admin setup passcode."}), 403

    conn = get_db()
    cur = conn.cursor(dictionary=True)

    cur.execute("SELECT id FROM users WHERE email = %s", (email,))
    if cur.fetchone():
        cur.close()
        conn.close()
        return jsonify({"error": "Email already registered."}), 409

    pw_hash = bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()
    cur.execute(
        "INSERT INTO users (name, email, password_hash, role, phone, organization, status) VALUES (%s, %s, %s, 'admin', %s, %s, 'active')",
        (name, email, pw_hash, data.get("phone"), data.get("organization") or "GreenTrack 360 HQ"),
    )
    conn.commit()
    user = {"id": cur.lastrowid, "name": name, "email": email, "role": "admin"}
    cur.close()
    conn.close()
    return jsonify({"token": sign_token(user), "user": user}), 201


@app.post("/api/auth/register")
def register():
    data = request.get_json() or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    pw = str(data.get("password", ""))
    if not name or "@" not in email or len(pw) < 6:
        return jsonify({"error": "Valid name, email, and password (min 6 chars) are required."}), 400

    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id FROM users WHERE email = %s", (email,))
    if cur.fetchone():
        cur.close()
        conn.close()
        return jsonify({"error": "Email already registered."}), 409

    pw_hash = bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()
    cur.execute(
        "INSERT INTO users (name, email, password_hash, role, phone, organization, status) VALUES (%s, %s, %s, 'volunteer', %s, %s, 'active')",
        (name, email, pw_hash, data.get("phone"), data.get("organization") or "Community Volunteer"),
    )
    conn.commit()
    user = {"id": cur.lastrowid, "name": name, "email": email, "role": "volunteer"}
    cur.close()
    conn.close()
    return jsonify({"token": sign_token(user), "user": user}), 201


@app.post("/api/auth/login")
def login():
    data = request.get_json() or {}
    email = str(data.get("email", "")).strip().lower()
    pw = str(data.get("password", ""))
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM users WHERE email = %s", (email,))
    row = cur.fetchone()
    cur.close()
    conn.close()
    if not row or not bcrypt.checkpw(pw.encode(), row["password_hash"].encode()):
        return jsonify({"error": "Invalid email or password."}), 401
    if row["status"] == "suspended":
        return jsonify({"error": "Account is suspended."}), 403
    user = {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "role": row["role"],
        "phone": row["phone"],
        "organization": row["organization"],
        "status": row["status"],
    }
    return jsonify({"token": sign_token(user), "user": user})


@app.get("/api/auth/me")
@require_auth()
def auth_me():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id, name, email, role, phone, organization, status, created_at FROM users WHERE id=%s", (request.user["id"],))
    row = cur.fetchone()
    cur.close()
    conn.close()
    if not row:
        return jsonify({"error": "User not found."}), 404
    return jsonify({"user": row})


@app.put("/api/auth/profile")
@require_auth()
def update_profile():
    data = request.get_json() or {}
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Name is required."}), 400
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    if data.get("password"):
        pw_hash = bcrypt.hashpw(str(data["password"]).encode(), bcrypt.gensalt()).decode()
        cur.execute(
            "UPDATE users SET name=%s, phone=%s, organization=%s, password_hash=%s WHERE id=%s",
            (name, data.get("phone"), data.get("organization"), pw_hash, request.user["id"]),
        )
    else:
        cur.execute(
            "UPDATE users SET name=%s, phone=%s, organization=%s WHERE id=%s",
            (name, data.get("phone"), data.get("organization"), request.user["id"]),
        )
    conn.commit()
    cur.execute("SELECT id, name, email, role, phone, organization, status FROM users WHERE id=%s", (request.user["id"],))
    user = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"user": user, "token": sign_token(user)})


@app.get("/api/users")
@require_auth(roles=["admin"])
def list_users():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id, name, email, role, phone, organization, status, created_at FROM users ORDER BY created_at DESC")
    users = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify({"users": users})


@app.post("/api/users")
@require_auth(roles=["admin"])
def create_user():
    data = request.get_json() or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    pw = str(data.get("password", ""))
    role = data.get("role", "volunteer")
    if role not in ("admin", "volunteer") or not name or "@" not in email or len(pw) < 6:
        return jsonify({"error": "Invalid user parameters. Allowed roles: admin or volunteer."}), 400
    pw_hash = bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        "INSERT INTO users (name, email, password_hash, role, phone, organization, status) VALUES (%s,%s,%s,%s,%s,%s,'active')",
        (name, email, pw_hash, role, data.get("phone"), data.get("organization")),
    )
    conn.commit()
    cur.execute("SELECT id, name, email, role, phone, organization, status FROM users WHERE id=%s", (cur.lastrowid,))
    u = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"user": u}), 201


@app.patch("/api/users/<int:user_id>")
@require_auth(roles=["admin"])
def patch_user(user_id):
    data = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id, role, status FROM users WHERE id=%s", (user_id,))
    target = cur.fetchone()
    if not target:
        cur.close()
        conn.close()
        return jsonify({"error": "User not found."}), 404
    next_role = data.get("role", target["role"])
    if next_role not in ("admin", "volunteer"):
        next_role = target["role"]
    next_status = data.get("status", target["status"])
    if next_status not in ("active", "suspended"):
        next_status = target["status"]
    cur.execute("UPDATE users SET role=%s, status=%s WHERE id=%s", (next_role, next_status, user_id))
    conn.commit()
    cur.execute("SELECT id, name, email, role, phone, organization, status FROM users WHERE id=%s", (user_id,))
    u = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"user": u})


@app.delete("/api/users/<int:user_id>")
@require_auth(roles=["admin"])
def delete_user(user_id):
    if user_id == request.user["id"]:
        return jsonify({"error": "Cannot delete active admin."}), 400
    conn = get_db()
    cur = conn.cursor()
    cur.execute("DELETE FROM users WHERE id=%s", (user_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"ok": True})


@app.get("/api/dashboard")
def dashboard():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        "SELECT pr.*, l.name AS location_name FROM plantation_records pr JOIN locations l ON pr.location_id = l.id"
    )
    records = cur.fetchall()

    cur.execute(
        """SELECT d.*,
                  (SELECT COUNT(*) FROM Volunteer_Registrations vr WHERE vr.drive_id = d.id AND vr.status = 'registered') AS volunteer_count,
                  (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id) AS trees_registered,
                  (SELECT COUNT(DISTINCT tmr.tree_id) FROM Tree_Monitoring_Records tmr JOIN Trees t ON tmr.tree_id = t.id WHERE t.drive_id = d.id) AS trees_monitored,
                  (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id AND t.current_condition = 'Healthy') AS healthy_trees,
                  (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id AND t.current_condition = 'Needs Attention') AS attention_trees,
                  (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id AND t.current_condition = 'Not Surviving') AS not_surviving_trees
           FROM Plantation_Drives d
           ORDER BY d.drive_date DESC"""
    )
    drives = cur.fetchall()

    cur.execute("SELECT id, drive_id, volunteer_id, current_condition FROM Trees")
    trees = cur.fetchall()
    cur.execute("SELECT COUNT(DISTINCT tree_id) AS c FROM Tree_Monitoring_Records")
    monitored_trees_count = cur.fetchone()["c"]
    cur.execute("SELECT * FROM Drive_Survival_Reports ORDER BY monitoring_date DESC, id DESC")
    survival_rows = cur.fetchall()
    latest_sr_by_drive = {}
    for sr in survival_rows:
        did = int(sr["drive_id"])
        if did not in latest_sr_by_drive:
            latest_sr_by_drive[did] = sr

    vol_mon_ids = {int(t["volunteer_id"]) for t in trees if t.get("volunteer_id")}
    cur.execute("SELECT DISTINCT volunteer_id FROM Tree_Monitoring_Records WHERE volunteer_id IS NOT NULL")
    for row in cur.fetchall():
        vol_mon_ids.add(int(row["volunteer_id"]))
    for sr in survival_rows:
        if sr.get("volunteer_id"):
            vol_mon_ids.add(int(sr["volunteer_id"]))

    cur.execute("SELECT COUNT(*) AS c FROM Volunteer_Registrations WHERE status = 'registered'")
    reg_volunteers_count = cur.fetchone()["c"]
    cur.execute("SELECT COUNT(*) AS c FROM users WHERE role = 'volunteer'")
    vol_users_count = cur.fetchone()["c"]
    cur.execute("SELECT COUNT(*) AS c FROM locations")
    loc_count = cur.fetchone()["c"]
    cur.close()
    conn.close()

    total_planted = total_healthy = total_unhealthy = total_dead = est_co2 = 0
    monthly, yearly, species_map, site_survival = {}, {}, {}, []
    for r in records:
        p = int(r["trees_planted"])
        h = int(r["healthy_count"])
        u = int(r["unhealthy_count"])
        d = int(r["dead_count"])
        c = estimate_carbon_kg(r)
        total_planted += p
        total_healthy += h
        total_unhealthy += u
        total_dead += d
        est_co2 += c
        m = str(r["planted_date"])[:7]
        monthly[m] = monthly.get(m, 0) + p
        y = str(r["planted_date"])[:4]
        yearly[y] = yearly.get(y, 0) + c
        species_map[r["species"]] = species_map.get(r["species"], 0) + p
        surv = h + u
        site_survival.append(
            {
                "location": r["location_name"],
                "planted": p,
                "surviving": surv,
                "rate": round((surv / p) * 100, 1) if p else 0,
            }
        )

    trees_healthy = sum(1 for t in trees if t["current_condition"] == "Healthy")
    trees_attention = sum(1 for t in trees if t["current_condition"] == "Needs Attention")
    trees_dead = sum(1 for t in trees if t["current_condition"] == "Not Surviving")

    total_portfolio_planted = total_planted + len(trees)
    surviving = total_healthy + total_unhealthy + trees_healthy + trees_attention

    return jsonify(
        {
            "stats": {
                "totalTreesPlanted": total_portfolio_planted,
                "totalSurviving": surviving,
                "survivalRate": round((surviving / total_portfolio_planted) * 100, 1) if total_portfolio_planted else 0,
                "estimatedCo2Kg": round(est_co2),
                "totalVolunteers": vol_users_count,
                "totalRegisteredVolunteers": reg_volunteers_count,
                "totalVolunteersMonitoring": len(vol_mon_ids),
                "totalLocations": loc_count,
                "totalDrives": len(drives),
                "activeDrives": sum(1 for d in drives if d["status"] == "published"),
                "completedDrives": sum(1 for d in drives if d["status"] == "completed"),
                "totalTreesRegistered": len(trees),
                "totalTreesMonitored": monitored_trees_count,
                "treesHealthy": trees_healthy,
                "treesNeedsAttention": trees_attention,
                "treesNotSurviving": trees_dead,
            },
            "healthBreakdown": {"healthy": total_healthy, "unhealthy": total_unhealthy, "dead": total_dead},
            "driveProgress": [
                {
                    "id": int(d["id"]),
                    "drive_code": d["drive_code"],
                    "title": d["title"],
                    "status": d["status"],
                    "drive_date": str(d["drive_date"]),
                    "location_name": d["location_name"],
                    "target_trees": int(d["target_trees"]),
                    "trees_registered": int(d["trees_registered"] or 0),
                    "trees_monitored": int(d["trees_monitored"] or 0),
                    "healthy_trees": int(latest_sr_by_drive[int(d["id"])]["total_trees_alive"]) if int(d["id"]) in latest_sr_by_drive else int(d["healthy_trees"] or 0),
                    "attention_trees": int(latest_sr_by_drive[int(d["id"])]["total_trees_needing_attention"]) if int(d["id"]) in latest_sr_by_drive else int(d["attention_trees"] or 0),
                    "not_surviving_trees": int(latest_sr_by_drive[int(d["id"])]["total_trees_dead"]) if int(d["id"]) in latest_sr_by_drive else int(d["not_surviving_trees"] or 0),
                    "reported_planted": int(latest_sr_by_drive[int(d["id"])]["total_trees_planted"]) if int(d["id"]) in latest_sr_by_drive else int(d["trees_registered"] or 0),
                    "volunteer_count": int(d["volunteer_count"] or 0),
                    "volunteer_capacity": int(d["volunteer_capacity"] or 0),
                }
                for d in drives
            ],
            "monthlyPlantations": [{"month": k, "trees": monthly[k]} for k in sorted(monthly)],
            "yearlyCarbon": [{"year": k, "co2Kg": yearly[k]} for k in sorted(yearly)],
            "speciesBreakdown": [{"species": k, "trees": v} for k, v in sorted(species_map.items(), key=lambda x: -x[1])],
            "survivalBySite": site_survival,
        }
    )


@app.get("/api/locations")
def get_locations():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """SELECT l.*,
                  (SELECT COUNT(*) FROM Plantation_Drives d WHERE d.location_id = l.id) AS drive_count,
                  (SELECT COALESCE(SUM(pr.trees_planted), 0) FROM plantation_records pr WHERE pr.location_id = l.id) AS total_trees
           FROM locations l ORDER BY l.id ASC"""
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    for r in rows:
        r["latitude"] = float(r["latitude"])
        r["longitude"] = float(r["longitude"])
        r["area_hectares"] = float(r["area_hectares"] or 0)
        r["total_trees"] = int(r["total_trees"] or 0)
    return jsonify({"locations": rows})


@app.post("/api/locations")
@require_auth(roles=["admin"])
def add_location():
    d = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        "INSERT INTO locations (name, address, city, state, latitude, longitude, area_hectares, soil_type, added_by) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
        (d["name"], d["address"], d["city"], d["state"], d["latitude"], d["longitude"], d.get("area_hectares", 1.0), d.get("soil_type", "Loamy"), request.user["id"]),
    )
    conn.commit()
    cur.execute("SELECT * FROM locations WHERE id=%s", (cur.lastrowid,))
    loc = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"location": loc}), 201


@app.put("/api/locations/<int:loc_id>")
@require_auth(roles=["admin"])
def update_location(loc_id):
    d = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        "UPDATE locations SET name=%s, address=%s, city=%s, state=%s, latitude=%s, longitude=%s, area_hectares=%s, soil_type=%s WHERE id=%s",
        (d["name"], d["address"], d.get("city", ""), d.get("state", ""), d["latitude"], d["longitude"], d.get("area_hectares", 1.0), d.get("soil_type", "Loamy"), loc_id),
    )
    conn.commit()
    cur.execute("SELECT * FROM locations WHERE id=%s", (loc_id,))
    loc = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"location": loc})


@app.delete("/api/locations/<int:loc_id>")
@require_auth(roles=["admin"])
def delete_location(loc_id):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("DELETE FROM locations WHERE id=%s", (loc_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"ok": True})


# ============================
# PLANTATION DRIVES ENDPOINTS
# ============================
@app.get("/api/drives")
def get_drives():
    user = current_user_optional()
    is_admin = user and user.get("role") == "admin"
    where_clause = "" if is_admin else "WHERE d.status IN ('published', 'completed')"
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        f"""SELECT d.*,
                   (SELECT COUNT(*) FROM Volunteer_Registrations vr WHERE vr.drive_id = d.id AND vr.status = 'registered') AS volunteer_count,
                   (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id) AS trees_registered,
                   (SELECT COUNT(DISTINCT tmr.tree_id) FROM Tree_Monitoring_Records tmr JOIN Trees t ON tmr.tree_id = t.id WHERE t.drive_id = d.id) AS trees_monitored
            FROM Plantation_Drives d
            {where_clause}
            ORDER BY d.drive_date DESC, d.id DESC"""
    )
    rows = cur.fetchall()
    joined_ids = set()
    if user:
        cur.execute("SELECT drive_id FROM Volunteer_Registrations WHERE user_id=%s AND status='registered'", (user["id"],))
        joined_ids = {int(r["drive_id"]) for r in cur.fetchall()}
    cur.close()
    conn.close()

    for r in rows:
        r["drive_date"] = str(r["drive_date"])
        r["latitude"] = float(r["latitude"])
        r["longitude"] = float(r["longitude"])
        r["volunteer_count"] = int(r["volunteer_count"] or 0)
        r["volunteer_capacity"] = int(r["volunteer_capacity"] or 0)
        r["available_slots"] = max(0, r["volunteer_capacity"] - r["volunteer_count"])
        r["trees_registered"] = int(r["trees_registered"] or 0)
        r["trees_monitored"] = int(r["trees_monitored"] or 0)
        r["joined"] = int(r["id"]) in joined_ids
    return jsonify({"drives": rows})


@app.post("/api/drives")
@require_auth(roles=["admin"])
def create_drive():
    d = request.form if request.form else (request.get_json() or {})
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    location_id = int(d["location_id"]) if d.get("location_id") else None
    location_name = str(d.get("location_name", "")).strip()
    lat = d.get("latitude")
    lng = d.get("longitude")
    if location_id and (not location_name or not lat or not lng):
        cur.execute("SELECT name, latitude, longitude FROM locations WHERE id=%s", (location_id,))
        loc = cur.fetchone()
        if loc:
            location_name = location_name or loc["name"]
            lat = lat or loc["latitude"]
            lng = lng or loc["longitude"]
    if not d.get("title") or not d.get("drive_date") or not location_name or lat is None or lng is None:
        cur.close()
        conn.close()
        return jsonify({"error": "Drive title, date, location, and GPS coordinates are required."}), 400

    try:
        uploaded_img, _ = save_uploaded_file(request.files.get("image"))
    except ValueError as exc:
        cur.close()
        conn.close()
        return jsonify({"error": str(exc)}), 400

    drive_code = f"DRV-{100 + secrets.randbelow(899)}-{str(int(datetime.utcnow().timestamp()))[-3:]}"
    status = d.get("status", "published")
    if status not in ("draft", "published", "cancelled", "completed"):
        status = "published"
    image_url = uploaded_img or d.get("image_url") or "/src/assets/images/sapling_planting_drive_1797397339404.jpg"

    cur.execute(
        """INSERT INTO Plantation_Drives
           (drive_code, title, description, drive_date, drive_time, location_id, location_name, latitude, longitude, target_trees, species, volunteer_capacity, instructions, image_url, status, created_by)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (
            drive_code,
            str(d["title"]).strip(),
            d.get("description", ""),
            d["drive_date"],
            d.get("drive_time", "08:00"),
            location_id,
            location_name,
            float(lat),
            float(lng),
            max(1, int(d.get("target_trees", 100))),
            str(d.get("species", "Neem")).strip(),
            max(1, int(d.get("volunteer_capacity", 50))),
            d.get("instructions", ""),
            image_url,
            status,
            request.user["id"],
        ),
    )
    conn.commit()
    cur.execute("SELECT * FROM Plantation_Drives WHERE id=%s", (cur.lastrowid,))
    drv = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"drive": drv}), 201


@app.put("/api/drives/<int:drive_id>")
@require_auth(roles=["admin"])
def update_drive(drive_id):
    d = request.form if request.form else (request.get_json() or {})
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM Plantation_Drives WHERE id=%s", (drive_id,))
    drv = cur.fetchone()
    if not drv:
        cur.close()
        conn.close()
        return jsonify({"error": "Plantation drive not found."}), 404

    try:
        uploaded_img, _ = save_uploaded_file(request.files.get("image"))
    except ValueError as exc:
        cur.close()
        conn.close()
        return jsonify({"error": str(exc)}), 400

    status = d.get("status", drv["status"])
    if status not in ("draft", "published", "cancelled", "completed"):
        status = drv["status"]

    cur.execute(
        """UPDATE Plantation_Drives
           SET title=%s, description=%s, drive_date=%s, drive_time=%s, location_id=%s, location_name=%s,
               latitude=%s, longitude=%s, target_trees=%s, species=%s, volunteer_capacity=%s,
               instructions=%s, image_url=%s, status=%s
           WHERE id=%s""",
        (
            str(d.get("title", drv["title"])).strip(),
            d.get("description", drv["description"]),
            d.get("drive_date", drv["drive_date"]),
            d.get("drive_time", drv["drive_time"]),
            int(d["location_id"]) if d.get("location_id") else drv["location_id"],
            str(d.get("location_name", drv["location_name"])).strip(),
            float(d.get("latitude", drv["latitude"])),
            float(d.get("longitude", drv["longitude"])),
            max(1, int(d.get("target_trees", drv["target_trees"]))),
            str(d.get("species", drv["species"])).strip(),
            max(1, int(d.get("volunteer_capacity", drv["volunteer_capacity"]))),
            d.get("instructions", drv["instructions"]),
            uploaded_img or d.get("image_url") or drv["image_url"],
            status,
            drive_id,
        ),
    )
    conn.commit()
    cur.execute("SELECT * FROM Plantation_Drives WHERE id=%s", (drive_id,))
    updated = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"drive": updated})


@app.delete("/api/drives/<int:drive_id>")
@require_auth(roles=["admin"])
def delete_drive(drive_id):
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("DELETE FROM Plantation_Drives WHERE id=%s", (drive_id,))
    recalculate_all_carbon_offsets(cur, "drive_deleted", user_id=request.user["id"], notes=f"Deleted plantation drive #{drive_id}")
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"ok": True})


@app.get("/api/drives/<int:drive_id>/volunteers")
@require_auth(roles=["admin"])
def drive_volunteers(drive_id):
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """SELECT vr.id, vr.status, vr.registered_at, u.id AS user_id, u.name, u.email, u.phone, u.organization,
                  (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = vr.drive_id AND t.volunteer_id = u.id) AS trees_added,
                  (SELECT COUNT(*) FROM Tree_Monitoring_Records tmr JOIN Trees t ON tmr.tree_id = t.id WHERE t.drive_id = vr.drive_id AND tmr.volunteer_id = u.id) AS monitoring_updates
           FROM Volunteer_Registrations vr
           JOIN users u ON vr.user_id = u.id
           WHERE vr.drive_id = %s AND vr.status = 'registered'
           ORDER BY vr.registered_at DESC""",
        (drive_id,),
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify({"volunteers": rows})


@app.post("/api/drives/<int:drive_id>/join")
@require_auth()
def join_drive(drive_id):
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM Plantation_Drives WHERE id=%s", (drive_id,))
    drv = cur.fetchone()
    if not drv:
        cur.close()
        conn.close()
        return jsonify({"error": "Plantation drive not found."}), 404
    if drv["status"] != "published":
        cur.close()
        conn.close()
        return jsonify({"error": "Only published plantation drives can be joined."}), 400

    cur.execute("SELECT id, status FROM Volunteer_Registrations WHERE drive_id=%s AND user_id=%s", (drive_id, request.user["id"]))
    existing = cur.fetchone()
    if existing and existing["status"] == "registered":
        cur.close()
        conn.close()
        return jsonify({"error": "You have already joined this plantation drive."}), 409

    cur.execute("SELECT COUNT(*) AS c FROM Volunteer_Registrations WHERE drive_id=%s AND status='registered'", (drive_id,))
    if cur.fetchone()["c"] >= int(drv["volunteer_capacity"]):
        cur.close()
        conn.close()
        return jsonify({"error": "This plantation drive has reached full volunteer capacity."}), 400

    if existing:
        cur.execute("UPDATE Volunteer_Registrations SET status='registered' WHERE id=%s", (existing["id"],))
    else:
        cur.execute("INSERT INTO Volunteer_Registrations (drive_id, user_id, status) VALUES (%s,%s,'registered')", (drive_id, request.user["id"]))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"ok": True, "message": f"Successfully registered for {drv['title']}."}), 201


@app.delete("/api/drives/<int:drive_id>/join")
@require_auth()
def leave_drive(drive_id):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("UPDATE Volunteer_Registrations SET status='cancelled' WHERE drive_id=%s AND user_id=%s", (drive_id, request.user["id"]))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"ok": True})


# ============================
# TREES & MONITORING ENDPOINTS
# ============================
TREE_SELECT_SQL = """SELECT t.*, d.title AS drive_title, d.drive_code, d.status AS drive_status,
                  u.name AS added_by_name, u.email AS added_by_email,
                  (SELECT COUNT(*) FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id) AS monitoring_count,
                  (SELECT tmr.monitoring_date FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS last_monitored_date,
                  (SELECT COALESCE(NULLIF(tmr.observations, ''), tmr.notes) FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS latest_notes,
                  (SELECT tmr.maintenance_notes FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS latest_maintenance_notes,
                  (SELECT mu.name FROM Tree_Monitoring_Records tmr LEFT JOIN users mu ON tmr.volunteer_id = mu.id WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS last_updated_by_name,
                  COALESCE((SELECT tp.photo_url FROM Tree_Photos tp WHERE tp.tree_id = t.id ORDER BY tp.id DESC LIMIT 1), t.photo_url) AS latest_photo_url
           FROM Trees t
           JOIN Plantation_Drives d ON t.drive_id = d.id
           LEFT JOIN users u ON t.volunteer_id = u.id"""


def serialize_tree_row(r):
    if not r:
        return None
    tree_id = int(r["id"])
    tree_uid = str(r["tree_uid"])
    r["id"] = tree_id
    r["tree_id"] = tree_id
    r["planting_date"] = str(r["planting_date"])
    r["latitude"] = float(r["latitude"])
    r["longitude"] = float(r["longitude"])
    r["plantation_spot"] = r.get("plantation_spot") or r.get("location_name")
    r["qr_code_url"] = r.get("qr_code_url") or f"/uploads/qr/{tree_uid}.png"
    r["public_passport_url"] = r.get("public_passport_url") or f"/?tree={tree_uid}"
    if r.get("last_monitored_date"):
        r["last_monitored_date"] = str(r["last_monitored_date"])
    if r.get("created_at"):
        r["created_at"] = str(r["created_at"])
    return r


@app.get("/api/trees")
def get_trees():
    user = current_user_optional()
    conds, params = [], []
    if request.args.get("drive_id"):
        conds.append("t.drive_id = %s")
        params.append(int(request.args["drive_id"]))
    if request.args.get("volunteer_id"):
        conds.append("t.volunteer_id = %s")
        params.append(int(request.args["volunteer_id"]))
    if request.args.get("species"):
        conds.append("t.species = %s")
        params.append(request.args["species"])
    if request.args.get("condition"):
        conds.append("t.current_condition = %s")
        params.append(request.args["condition"])
    if request.args.get("location"):
        conds.append("LOWER(t.location_name) LIKE %s")
        params.append(f"%{request.args['location'].lower()}%")
    if request.args.get("date_from"):
        conds.append("t.planting_date >= %s")
        params.append(request.args["date_from"])
    if request.args.get("date_to"):
        conds.append("t.planting_date <= %s")
        params.append(request.args["date_to"])
    if request.args.get("monitoring_date"):
        conds.append("EXISTS (SELECT 1 FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id AND tmr.monitoring_date = %s)")
        params.append(request.args["monitoring_date"])
    if request.args.get("mine") == "1" and user:
        conds.append("t.drive_id IN (SELECT vr.drive_id FROM Volunteer_Registrations vr WHERE vr.user_id=%s AND vr.status='registered')")
        params.append(user["id"])

    where = f"WHERE {' AND '.join(conds)}" if conds else ""
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(f"{TREE_SELECT_SQL} {where} ORDER BY t.updated_at DESC, t.id DESC", tuple(params))
    rows = [serialize_tree_row(r) for r in cur.fetchall()]
    cur.close()
    conn.close()
    return jsonify({"trees": rows})


@app.get("/api/trees/public/<tree_uid>")
def get_public_tree(tree_uid):
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """SELECT t.*, d.title AS drive_title, d.drive_code, d.drive_date, u.name AS added_by_name
           FROM Trees t
           JOIN Plantation_Drives d ON t.drive_id = d.id
           LEFT JOIN users u ON t.volunteer_id = u.id
           WHERE t.tree_uid = %s""",
        (tree_uid.strip(),),
    )
    tree = cur.fetchone()
    if not tree:
        cur.close()
        conn.close()
        return jsonify({"error": "Tree record not found."}), 404
    tree = serialize_tree_row(tree)
    tree["drive_date"] = str(tree["drive_date"])

    cur.execute(
        """SELECT tmr.*, u.name AS volunteer_name
           FROM Tree_Monitoring_Records tmr LEFT JOIN users u ON tmr.volunteer_id = u.id
           WHERE tmr.tree_id = %s ORDER BY tmr.monitoring_date DESC, tmr.id DESC""",
        (tree["id"],),
    )
    history = cur.fetchall()
    for h in history:
        h["monitoring_date"] = str(h["monitoring_date"])

    cur.execute(
        """SELECT tp.*, u.name AS uploader_name
           FROM Tree_Photos tp LEFT JOIN users u ON tp.uploaded_by = u.id
           WHERE tp.tree_id = %s ORDER BY tp.id DESC""",
        (tree["id"],),
    )
    photos = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify({"tree": tree, "history": history, "photos": photos})


@app.get("/api/trees/<int:tree_id>/history")
def get_tree_history(tree_id):
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """SELECT tmr.*, u.name AS volunteer_name, u.email AS volunteer_email
           FROM Tree_Monitoring_Records tmr LEFT JOIN users u ON tmr.volunteer_id = u.id
           WHERE tmr.tree_id = %s ORDER BY tmr.monitoring_date DESC, tmr.id DESC""",
        (tree_id,),
    )
    history = cur.fetchall()
    for h in history:
        h["monitoring_date"] = str(h["monitoring_date"])
    cur.execute(
        """SELECT tp.*, u.name AS uploader_name
           FROM Tree_Photos tp LEFT JOIN users u ON tp.uploaded_by = u.id
           WHERE tp.tree_id = %s ORDER BY tp.id DESC""",
        (tree_id,),
    )
    photos = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify({"history": history, "photos": photos})


@app.post("/api/trees")
@require_auth()
def create_tree():
    d = request.form if request.form else (request.get_json() or {})
    try:
        drive_id = int(d.get("drive_id") or 0)
    except (ValueError, TypeError):
        return jsonify({"success": False, "error": "Please select a valid joined plantation drive."}), 400
    if not drive_id:
        return jsonify({"success": False, "error": "Please select a valid joined plantation drive."}), 400

    conn = get_db()
    cur = conn.cursor(dictionary=True)
    photo_disk_path = None
    qr_disk_path = None
    try:
        if request.user["role"] != "admin":
            cur.execute(
                "SELECT id FROM Volunteer_Registrations WHERE drive_id=%s AND user_id=%s AND status='registered'",
                (drive_id, request.user["id"]),
            )
            if not cur.fetchone():
                return jsonify({"success": False, "error": "You must join this plantation drive before registering or monitoring trees."}), 403

        cur.execute("SELECT * FROM Plantation_Drives WHERE id=%s", (drive_id,))
        drv = cur.fetchone()
        if not drv:
            return jsonify({"success": False, "error": "Selected plantation drive not found."}), 404

        tree_name = str(d.get("tree_name", "")).strip()
        species = str(d.get("species") or "").strip()
        sci_name = str(d.get("scientific_name") or "").strip() or SPECIES_RATES.get(species, {}).get("scientific", "Native flora")
        planting_date = str(d.get("planting_date") or "").strip()
        plantation_spot = str(d.get("plantation_spot") or d.get("location_name") or drv["location_name"]).strip()
        location_name = str(d.get("location_name") or plantation_spot or drv["location_name"]).strip()
        try:
            lat = float(d["latitude"]) if d.get("latitude") not in (None, "") else float(drv["latitude"])
            lng = float(d["longitude"]) if d.get("longitude") not in (None, "") else float(drv["longitude"])
        except (ValueError, TypeError):
            return jsonify({"success": False, "error": "Valid GPS coordinates are required."}), 400

        if not tree_name or not species or not plantation_spot or not planting_date or not (-90 <= lat <= 90) or not (-180 <= lng <= 180):
            return jsonify({"success": False, "error": "Tree name, species, plantation spot, planting date, and valid GPS coordinates are required."}), 400

        cur.execute("SELECT id, tree_uid FROM Trees WHERE drive_id=%s AND LOWER(tree_name)=LOWER(%s)", (drive_id, tree_name))
        dup = cur.fetchone()
        if dup:
            return jsonify({"success": False, "error": f'A tree named "{tree_name}" is already registered in this drive ({dup["tree_uid"]}).'}), 409

        raw_cond = str(d.get("initial_condition") or d.get("current_condition") or "Healthy").strip()
        if raw_cond in ("Dead", "Not Surviving"):
            condition = "Not Surviving"
        elif raw_cond in ("At Risk", "Needs Attention"):
            condition = "Needs Attention"
        else:
            condition = "Healthy"
        maintenance_notes = str(d.get("maintenance_notes") or d.get("notes") or "").strip() or "Initial planting and baseline registration."

        try:
            photo_url, photo_disk_path = save_uploaded_file(request.files.get("photo"))
        except ValueError as exc:
            return jsonify({"success": False, "error": str(exc)}), 400

        conn.start_transaction()
        cur.execute("SELECT COALESCE(MAX(id), 0) AS max_id FROM Trees")
        seq = 1001 + int(cur.fetchone()["max_id"] or 0)
        tree_uid = f"GT360-T-{seq}-{secrets.token_hex(2).upper()}"
        public_passport_url = f"/?tree={tree_uid}"
        base_url = (os.getenv("FRONTEND_URL") or request.host_url).rstrip("/")
        qr_code_url, qr_disk_path = generate_tree_qr_png(tree_uid, f"{base_url}{public_passport_url}")

        age_cat = derive_age_category(planting_date, d.get("age_category"))
        cur.execute(
            """INSERT INTO Trees (tree_uid, drive_id, volunteer_id, tree_name, species, scientific_name, planting_date, location_name, plantation_spot, latitude, longitude, initial_condition, current_condition, age_category, photo_url, qr_code_url, public_passport_url, maintenance_notes)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (tree_uid, drive_id, request.user["id"], tree_name, species, sci_name, planting_date, location_name, plantation_spot, lat, lng, condition, condition, age_cat, photo_url, qr_code_url, public_passport_url, maintenance_notes),
        )
        tree_id = cur.lastrowid

        cur.execute(
            """INSERT INTO Tree_Monitoring_Records (tree_id, volunteer_id, monitoring_date, tree_condition, photograph_url, observations, maintenance_notes, notes, latitude, longitude)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (tree_id, request.user["id"], planting_date, condition, photo_url, "Initial sapling planting & GPS tagging.", maintenance_notes, maintenance_notes, lat, lng),
        )
        rec_id = cur.lastrowid

        if photo_url:
            cur.execute(
                "INSERT INTO Tree_Photos (tree_id, monitoring_record_id, uploaded_by, photo_url, caption) VALUES (%s,%s,%s,%s,%s)",
                (tree_id, rec_id, request.user["id"], photo_url, d.get("caption") or f"{tree_name} baseline photo"),
            )

        recalculate_tree_carbon_offset(
            cur,
            tree_id,
            "tree_registered",
            user_id=request.user["id"],
            notes=f"Registered {tree_uid} ({species}, {age_cat}, {condition})",
        )

        conn.commit()
        cur.execute(f"{TREE_SELECT_SQL} WHERE t.id=%s", (tree_id,))
        created = serialize_tree_row(cur.fetchone())
        if not created or not created.get("tree_id") or not created.get("tree_uid"):
            raise RuntimeError("Failed to retrieve complete tree record after commit.")

        return jsonify({
            "success": True,
            "message": "Tree registered successfully",
            "tree_id": created["tree_id"],
            "tree_uid": created["tree_uid"],
            "tree_name": created["tree_name"],
            "species": created["species"],
            "scientific_name": created["scientific_name"],
            "drive_id": created["drive_id"],
            "volunteer_id": created["volunteer_id"],
            "planting_date": created["planting_date"],
            "latitude": created["latitude"],
            "longitude": created["longitude"],
            "plantation_spot": created["plantation_spot"],
            "initial_condition": created["initial_condition"],
            "photo_url": created["photo_url"],
            "qr_code_url": created["qr_code_url"],
            "public_passport_url": created["public_passport_url"],
            "created_at": created.get("created_at"),
            "tree": created,
        }), 201
    except Exception as exc:
        try:
            conn.rollback()
        except Exception:
            pass
        remove_file_quietly(photo_disk_path)
        remove_file_quietly(qr_disk_path)
        return jsonify({"success": False, "error": str(exc)}), 500
    finally:
        cur.close()
        conn.close()


@app.put("/api/trees/<int:tree_id>")
@require_auth(roles=["admin"])
def update_tree(tree_id):
    d = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM Trees WHERE id=%s", (tree_id,))
    t = cur.fetchone()
    if not t:
        cur.close()
        conn.close()
        return jsonify({"error": "Tree not found."}), 404

    cond = d.get("current_condition", t["current_condition"])
    if cond not in ("Healthy", "Needs Attention", "Not Surviving"):
        cond = t["current_condition"]

    next_loc = str(d.get("location_name", t["location_name"])).strip()
    next_spot = str(d.get("plantation_spot") or d.get("location_name") or t.get("plantation_spot") or next_loc).strip()
    next_planting_date = d.get("planting_date", t["planting_date"])
    next_age = derive_age_category(next_planting_date, d.get("age_category", t.get("age_category")))

    cur.execute(
        """UPDATE Trees
           SET tree_name=%s, species=%s, scientific_name=%s, planting_date=%s, location_name=%s, plantation_spot=%s,
               latitude=%s, longitude=%s, current_condition=%s, age_category=%s
           WHERE id=%s""",
        (
            str(d.get("tree_name", t["tree_name"])).strip(),
            str(d.get("species", t["species"])).strip(),
            str(d.get("scientific_name", t["scientific_name"] or "")).strip(),
            next_planting_date,
            next_loc,
            next_spot,
            float(d.get("latitude", t["latitude"])),
            float(d.get("longitude", t["longitude"])),
            cond,
            next_age,
            tree_id,
        ),
    )
    if d.get("current_condition") and d.get("current_condition") != t["current_condition"]:
        cur.execute(
            """INSERT INTO Tree_Monitoring_Records
               (tree_id, volunteer_id, monitoring_date, tree_condition, observations, maintenance_notes, notes, latitude, longitude)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (
                tree_id,
                request.user["id"],
                str(datetime.utcnow().date()),
                cond,
                f"Admin condition update to {cond}",
                "",
                f"Admin condition update to {cond}",
                float(d.get("latitude", t["latitude"])),
                float(d.get("longitude", t["longitude"])),
            ),
        )
    recalculate_tree_carbon_offset(
        cur,
        tree_id,
        "tree_updated",
        user_id=request.user["id"],
        notes=f"Admin updated {t['tree_uid']} ({next_age}, {cond})",
    )
    conn.commit()
    cur.execute(f"{TREE_SELECT_SQL} WHERE t.id=%s", (tree_id,))
    updated = serialize_tree_row(cur.fetchone())
    cur.close()
    conn.close()
    return jsonify({"tree": updated})


@app.post("/api/trees/<int:tree_id>/monitor")
@require_auth()
def monitor_tree(tree_id):
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM Trees WHERE id=%s", (tree_id,))
    tree = cur.fetchone()
    if not tree:
        cur.close()
        conn.close()
        return jsonify({"error": "Tree not found."}), 404

    if request.user["role"] != "admin":
        cur.execute(
            "SELECT id FROM Volunteer_Registrations WHERE drive_id=%s AND user_id=%s AND status='registered'",
            (tree["drive_id"], request.user["id"]),
        )
        if not cur.fetchone():
            cur.close()
            conn.close()
            return jsonify({"error": "Only volunteers who joined this drive can submit monitoring updates for its trees."}), 403

    d = request.form if request.form else (request.get_json() or {})
    monitoring_date = str(d.get("monitoring_date") or datetime.utcnow().date())
    raw_cond = str(d.get("tree_condition") or "").strip()
    if raw_cond in ("Dead", "Not Surviving"):
        cond = "Not Surviving"
    elif raw_cond in ("At Risk", "Needs Attention"):
        cond = "Needs Attention"
    elif raw_cond == "Healthy":
        cond = "Healthy"
    else:
        cond = tree["current_condition"]
    lat = float(d["latitude"]) if d.get("latitude") not in (None, "") else float(tree["latitude"])
    lng = float(d["longitude"]) if d.get("longitude") not in (None, "") else float(tree["longitude"])
    observations = str(d.get("observations") or d.get("notes") or "").strip()
    if raw_cond == "At Risk" and "at risk" not in observations.lower():
        observations = f"[At Risk] {observations or 'Tree flagged as At Risk during monitoring.'}"
    maintenance_notes = str(d.get("maintenance_notes") or "").strip()
    combined = " · ".join([x for x in [observations, maintenance_notes] if x]) or "Routine monitoring update."

    try:
        photo_url, _ = save_uploaded_file(request.files.get("photo"))
    except ValueError as exc:
        cur.close()
        conn.close()
        return jsonify({"error": str(exc)}), 400

    cur.execute(
        """INSERT INTO Tree_Monitoring_Records (tree_id, volunteer_id, monitoring_date, tree_condition, photograph_url, observations, maintenance_notes, notes, latitude, longitude)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (tree_id, request.user["id"], monitoring_date, cond, photo_url, observations or combined, maintenance_notes, combined, lat, lng),
    )
    rec_id = cur.lastrowid

    cur.execute(
        "UPDATE Trees SET current_condition=%s, latitude=%s, longitude=%s, photo_url=COALESCE(%s, photo_url) WHERE id=%s",
        (cond, lat, lng, photo_url, tree_id),
    )

    if photo_url:
        cur.execute(
            "INSERT INTO Tree_Photos (tree_id, monitoring_record_id, uploaded_by, photo_url, caption) VALUES (%s,%s,%s,%s,%s)",
            (tree_id, rec_id, request.user["id"], photo_url, d.get("caption") or f"Monitoring update ({monitoring_date})"),
        )

    recalculate_tree_carbon_offset(
        cur,
        tree_id,
        "monitoring_and_photo_updated" if photo_url else "monitoring_updated",
        user_id=request.user["id"],
        notes=f"Monitoring update on {monitoring_date}: {tree['tree_uid']} -> {cond}",
    )

    conn.commit()
    cur.execute(f"{TREE_SELECT_SQL} WHERE t.id=%s", (tree_id,))
    updated_tree = serialize_tree_row(cur.fetchone())
    cur.close()
    conn.close()
    return jsonify({"tree": updated_tree, "monitoring_record_id": rec_id}), 201


@app.get("/api/survival-reports")
def get_survival_reports():
    user = current_user_optional()
    conds, params = [], []
    if request.args.get("drive_id"):
        conds.append("sr.drive_id = %s")
        params.append(int(request.args["drive_id"]))
    if request.args.get("volunteer_id"):
        conds.append("sr.volunteer_id = %s")
        params.append(int(request.args["volunteer_id"]))
    if request.args.get("mine") == "1" and user:
        conds.append("sr.volunteer_id = %s")
        params.append(user["id"])
    where = f"WHERE {' AND '.join(conds)}" if conds else ""
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        f"""SELECT sr.*, d.title AS drive_title, d.drive_code, d.location_name,
                   u.name AS volunteer_name, u.email AS volunteer_email
            FROM Drive_Survival_Reports sr
            JOIN Plantation_Drives d ON sr.drive_id = d.id
            JOIN users u ON sr.volunteer_id = u.id
            {where}
            ORDER BY sr.monitoring_date DESC, sr.id DESC""",
        tuple(params),
    )
    rows = cur.fetchall()
    for r in rows:
        r["monitoring_date"] = str(r["monitoring_date"])
    cur.close()
    conn.close()
    return jsonify({"reports": rows})


@app.post("/api/survival-reports")
@require_auth()
def create_survival_report():
    d = request.form if request.form else (request.get_json() or {})
    drive_id = int(d.get("drive_id") or 0)
    if not drive_id:
        return jsonify({"error": "Please select a plantation drive."}), 400

    conn = get_db()
    cur = conn.cursor(dictionary=True)
    if request.user["role"] != "admin":
        cur.execute(
            "SELECT id FROM Volunteer_Registrations WHERE drive_id=%s AND user_id=%s AND status='registered'",
            (drive_id, request.user["id"]),
        )
        if not cur.fetchone():
            cur.close()
            conn.close()
            return jsonify({"error": "You must join this plantation drive before submitting survival updates."}), 403

    try:
        planted = int(d.get("total_trees_planted") or 0)
        alive = int(d.get("total_trees_alive") or 0)
        dead = int(d.get("total_trees_dead") or 0)
        attention = int(d.get("total_trees_needing_attention") or 0)
    except (ValueError, TypeError):
        cur.close()
        conn.close()
        return jsonify({"error": "Tree counts must be valid whole numbers."}), 400

    if planted <= 0 or alive < 0 or dead < 0 or attention < 0 or (alive + dead + attention > planted):
        cur.close()
        conn.close()
        return jsonify({"error": "Alive + Dead + Needs Attention cannot exceed Total Trees Planted."}), 400

    monitoring_date = str(d.get("monitoring_date") or datetime.utcnow().date()).strip()
    notes = str(d.get("notes") or "").strip()
    unclassified = planted - (alive + dead + attention)
    try:
        photo_url, _ = save_uploaded_file(request.files.get("photo"))
    except ValueError as exc:
        cur.close()
        conn.close()
        return jsonify({"error": str(exc)}), 400

    cur.execute(
        """INSERT INTO Drive_Survival_Reports
           (drive_id, volunteer_id, total_trees_planted, total_trees_alive, total_trees_dead, total_trees_needing_attention, unclassified_trees, monitoring_date, notes, photo_url)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (drive_id, request.user["id"], planted, alive, dead, attention, unclassified, monitoring_date, notes, photo_url),
    )
    conn.commit()
    cur.execute(
        """SELECT sr.*, d.title AS drive_title, d.drive_code, d.location_name,
                  u.name AS volunteer_name, u.email AS volunteer_email
           FROM Drive_Survival_Reports sr
           JOIN Plantation_Drives d ON sr.drive_id = d.id
           JOIN users u ON sr.volunteer_id = u.id
           WHERE sr.id=%s""",
        (cur.lastrowid,),
    )
    rep = cur.fetchone()
    rep["monitoring_date"] = str(rep["monitoring_date"])
    cur.close()
    conn.close()
    return jsonify({"report": rep}), 201


@app.get("/api/monitoring/summary")
def monitoring_summary():
    user = current_user_optional()
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id, drive_code, title, location_name, status, drive_date, target_trees FROM Plantation_Drives ORDER BY drive_date DESC")
    drives = cur.fetchall()
    cur.execute("SELECT id, drive_id, volunteer_id, current_condition FROM Trees")
    trees = cur.fetchall()
    cur.execute(
        """SELECT sr.*, u.name AS volunteer_name
           FROM Drive_Survival_Reports sr
           JOIN users u ON sr.volunteer_id = u.id
           ORDER BY sr.monitoring_date DESC, sr.id DESC"""
    )
    reports = cur.fetchall()
    cur.execute(
        """SELECT DISTINCT u.id, u.name, u.email
           FROM users u
           WHERE u.id IN (
             SELECT DISTINCT volunteer_id FROM Trees WHERE volunteer_id IS NOT NULL
             UNION SELECT DISTINCT volunteer_id FROM Tree_Monitoring_Records WHERE volunteer_id IS NOT NULL
             UNION SELECT DISTINCT volunteer_id FROM Drive_Survival_Reports
             UNION SELECT DISTINCT user_id FROM Volunteer_Registrations WHERE status='registered'
           )
           ORDER BY u.name ASC"""
    )
    vols = cur.fetchall()
    cur.execute(
        """SELECT COUNT(DISTINCT volunteer_id) AS c FROM (
             SELECT volunteer_id FROM Trees WHERE volunteer_id IS NOT NULL
             UNION SELECT volunteer_id FROM Tree_Monitoring_Records WHERE volunteer_id IS NOT NULL
             UNION SELECT volunteer_id FROM Drive_Survival_Reports
           ) sub"""
    )
    mon_vol_count = cur.fetchone()["c"]
    joined_ids = set()
    if user:
        cur.execute("SELECT drive_id FROM Volunteer_Registrations WHERE user_id=%s AND status='registered'", (user["id"],))
        joined_ids = {int(r["drive_id"]) for r in cur.fetchall()}
    cur.close()
    conn.close()

    def compute_scope(drive_rows, tree_rows, report_rows):
        t_by_d, latest_by_d, cnt_by_d = {}, {}, {}
        for t in tree_rows:
            t_by_d.setdefault(int(t["drive_id"]), []).append(t)
        for r in report_rows:
            did = int(r["drive_id"])
            cnt_by_d[did] = cnt_by_d.get(did, 0) + 1
            if did not in latest_by_d:
                latest_by_d[did] = r
        tot_mon = tot_pl = tot_al = tot_de = tot_at = tot_un = tot_tag = 0
        breakdown = []
        for d in drive_rows:
            did = int(d["id"])
            dt = t_by_d.get(did, [])
            tagged = len(dt)
            latest = latest_by_d.get(did)
            planted = int(latest["total_trees_planted"]) if latest else tagged
            alive = int(latest["total_trees_alive"]) if latest else sum(1 for x in dt if x["current_condition"] == "Healthy")
            dead = int(latest["total_trees_dead"]) if latest else sum(1 for x in dt if x["current_condition"] == "Not Surviving")
            attn = int(latest["total_trees_needing_attention"]) if latest else sum(1 for x in dt if x["current_condition"] == "Needs Attention")
            uncl = int(latest["unclassified_trees"]) if latest else 0
            mon = max(tagged, planted)
            tot_mon += mon
            tot_pl += planted
            tot_al += alive
            tot_de += dead
            tot_at += attn
            tot_un += uncl
            tot_tag += tagged
            breakdown.append(
                {
                    "drive_id": did,
                    "drive_code": d["drive_code"],
                    "drive_title": d["title"],
                    "location_name": d["location_name"],
                    "drive_date": str(d["drive_date"]),
                    "status": d["status"],
                    "tagged_trees": tagged,
                    "total_trees_monitoring": mon,
                    "total_trees_planted": planted,
                    "total_trees_alive": alive,
                    "total_trees_dead": dead,
                    "trees_needing_attention": attn,
                    "unclassified_trees": uncl,
                    "last_survival_date": str(latest["monitoring_date"]) if latest else None,
                    "last_survival_by": latest["volunteer_name"] if latest else None,
                    "survival_updates_count": cnt_by_d.get(did, 0),
                }
            )
        return {
            "totalTreesMonitoring": tot_mon,
            "totalTreesPlanted": tot_pl,
            "totalTreesAlive": tot_al,
            "totalTreesDead": tot_de,
            "treesNeedingAttention": tot_at,
            "unclassifiedTrees": tot_un,
            "taggedTreesCount": tot_tag,
            "survivalReportsCount": len(report_rows),
            "driveBreakdown": breakdown,
        }

    overall = compute_scope(drives, trees, reports)
    joined_scope = compute_scope(
        [d for d in drives if int(d["id"]) in joined_ids],
        [t for t in trees if int(t["drive_id"]) in joined_ids],
        [r for r in reports if int(r["drive_id"]) in joined_ids],
    )
    my_trees = [t for t in trees if user and t.get("volunteer_id") == user["id"]]
    my_reports = [r for r in reports if user and r.get("volunteer_id") == user["id"]]
    my_dids = joined_ids | {int(t["drive_id"]) for t in my_trees} | {int(r["drive_id"]) for r in my_reports}
    mine = compute_scope([d for d in drives if int(d["id"]) in my_dids], my_trees, my_reports)
    return jsonify(
        {
            "overall": overall,
            "joinedDrives": joined_scope,
            "mine": mine,
            "totalVolunteersMonitoring": int(mon_vol_count or 0),
            "volunteers": vols,
        }
    )


@app.get("/api/plantations")
def get_plantations():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """SELECT pr.*, l.name AS location_name, l.address AS location_address, l.latitude, l.longitude, d.title AS drive_title
           FROM plantation_records pr
           JOIN locations l ON pr.location_id = l.id
           LEFT JOIN Plantation_Drives d ON pr.drive_id = d.id
           ORDER BY pr.planted_date DESC"""
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    for r in rows:
        r["planted_date"] = str(r["planted_date"])
        r["latitude"] = float(r["latitude"])
        r["longitude"] = float(r["longitude"])
        r["co2_kg"] = estimate_carbon_kg(r)
        r["survival_pct"] = round(((r["healthy_count"] + r["unhealthy_count"]) / r["trees_planted"]) * 100, 1) if r["trees_planted"] else 0
    return jsonify({"records": rows})


@app.post("/api/plantations")
@require_auth(roles=["admin"])
def create_plantation():
    d = request.get_json() or {}
    code = f"TR-{secrets.randbelow(8999) + 1000}"
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """INSERT INTO plantation_records
           (record_code, drive_id, location_id, species, planted_date, trees_planted, healthy_count, unhealthy_count, dead_count, growth_stage, organization, recorded_by, notes)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (
            code,
            d.get("drive_id") or None,
            d["location_id"],
            d["species"],
            d["planted_date"],
            d["trees_planted"],
            d.get("healthy_count", 0),
            d.get("unhealthy_count", 0),
            d.get("dead_count", 0),
            d.get("growth_stage", "Sapling"),
            d["organization"],
            request.user["id"],
            d.get("notes", ""),
        ),
    )
    conn.commit()
    cur.execute("SELECT * FROM plantation_records WHERE id=%s", (cur.lastrowid,))
    rec = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"record": rec}), 201


@app.put("/api/plantations/<int:rec_id>")
@require_auth(roles=["admin"])
def update_plantation(rec_id):
    d = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """UPDATE plantation_records
           SET drive_id=%s, location_id=%s, species=%s, planted_date=%s, trees_planted=%s,
               healthy_count=%s, unhealthy_count=%s, dead_count=%s, growth_stage=%s, organization=%s, notes=%s
           WHERE id=%s""",
        (
            d.get("drive_id") or None,
            d["location_id"],
            d["species"],
            d["planted_date"],
            d["trees_planted"],
            d.get("healthy_count", 0),
            d.get("unhealthy_count", 0),
            d.get("dead_count", 0),
            d.get("growth_stage", "Sapling"),
            d["organization"],
            d.get("notes", ""),
            rec_id,
        ),
    )
    conn.commit()
    cur.execute("SELECT * FROM plantation_records WHERE id=%s", (rec_id,))
    rec = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"record": rec})


@app.delete("/api/plantations/<int:rec_id>")
@require_auth(roles=["admin"])
def delete_plantation(rec_id):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("DELETE FROM plantation_records WHERE id=%s", (rec_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"ok": True})


@app.get("/api/photos")
def get_photos():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """SELECT p.*, u.name AS uploader_name, d.title AS drive_title, l.name AS location_name
           FROM photos p LEFT JOIN users u ON p.uploaded_by=u.id
           LEFT JOIN Plantation_Drives d ON p.drive_id=d.id LEFT JOIN locations l ON p.location_id=l.id
           ORDER BY p.created_at DESC"""
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify({"photos": rows})


@app.post("/api/photos")
@require_auth()
def upload_photo():
    if "photo" not in request.files:
        return jsonify({"error": "Photo file required."}), 400
    try:
        file_url, _ = save_uploaded_file(request.files["photo"])
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        "INSERT INTO photos (drive_id, location_id, uploaded_by, file_url, caption, latitude, longitude) VALUES (%s,%s,%s,%s,%s,%s,%s)",
        (
            request.form.get("drive_id") or None,
            request.form.get("location_id") or None,
            request.user["id"],
            file_url,
            request.form.get("caption", ""),
            request.form.get("latitude") or None,
            request.form.get("longitude") or None,
        ),
    )
    photo_id = cur.lastrowid
    if request.form.get("tree_id"):
        tid = int(request.form.get("tree_id"))
        cur.execute(
            "INSERT INTO Tree_Photos (tree_id, uploaded_by, photo_url, caption) VALUES (%s,%s,%s,%s)",
            (tid, request.user["id"], file_url, request.form.get("caption") or "Field photograph upload"),
        )
        recalculate_tree_carbon_offset(cur, tid, "photo_uploaded", user_id=request.user["id"], notes=f"Photograph uploaded for tree #{tid}")
    conn.commit()
    cur.execute("SELECT * FROM photos WHERE id=%s", (photo_id,))
    photo = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"photo": photo}), 201


@app.get("/api/feedback")
def get_feedback():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        "SELECT f.*, u.name AS user_name, d.title AS drive_title FROM feedback f JOIN users u ON f.user_id=u.id JOIN Plantation_Drives d ON f.drive_id=d.id ORDER BY f.created_at DESC"
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify({"feedback": rows})


@app.post("/api/feedback")
@require_auth()
def add_feedback():
    d = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        "INSERT INTO feedback (drive_id, user_id, rating, comment) VALUES (%s,%s,%s,%s)",
        (d["drive_id"], request.user["id"], d.get("rating", 5), d["comment"]),
    )
    conn.commit()
    cur.execute("SELECT * FROM feedback WHERE id=%s", (cur.lastrowid,))
    fb = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"feedback": fb}), 201


def query_report_data():
    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    drive_id = request.args.get("drive_id")
    location_id = request.args.get("location_id")

    conds, params = [], []
    if date_from:
        conds.append("pr.planted_date >= %s")
        params.append(date_from)
    if date_to:
        conds.append("pr.planted_date <= %s")
        params.append(date_to)
    if drive_id:
        conds.append("pr.drive_id = %s")
        params.append(int(drive_id))
    if location_id:
        conds.append("pr.location_id = %s")
        params.append(int(location_id))

    where = f"WHERE {' AND '.join(conds)}" if conds else ""
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        f"""SELECT pr.*, l.name AS location_name, l.address, l.latitude, l.longitude,
                   d.title AS drive_title
            FROM plantation_records pr
            JOIN locations l ON pr.location_id = l.id
            LEFT JOIN Plantation_Drives d ON pr.drive_id = d.id
            {where} ORDER BY pr.planted_date DESC""",
        tuple(params),
    )
    records = cur.fetchall()
    for r in records:
        r["planted_date"] = str(r["planted_date"])
        r["latitude"] = float(r["latitude"])
        r["longitude"] = float(r["longitude"])
        r["co2_kg"] = estimate_carbon_kg(r)

    cur.execute(
        """SELECT d.*,
                  (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id) AS trees_monitored
           FROM Plantation_Drives d ORDER BY d.drive_date DESC"""
    )
    drives = cur.fetchall()
    cur.execute("SELECT vr.drive_id, u.name FROM Volunteer_Registrations vr JOIN users u ON vr.user_id=u.id WHERE vr.status='registered'")
    vol_map = {}
    for v in cur.fetchall():
        vol_map.setdefault(int(v["drive_id"]), []).append(v["name"])

    for d in drives:
        d["drive_date"] = str(d["drive_date"])
        vols = vol_map.get(int(d["id"]), [])
        d["volunteer_count"] = len(vols)
        d["volunteers"] = ", ".join(vols)

    cur.execute(
        "SELECT r.*, d.title AS drive_title, l.name AS location_name, u.name AS generated_by_name FROM reports r LEFT JOIN Plantation_Drives d ON r.drive_id=d.id LEFT JOIN locations l ON r.location_id=l.id LEFT JOIN users u ON r.generated_by=u.id ORDER BY r.created_at DESC"
    )
    saved = cur.fetchall()
    cur.close()
    conn.close()

    total_trees = sum(r["trees_planted"] for r in records)
    healthy = sum(r["healthy_count"] for r in records)
    unhealthy = sum(r["unhealthy_count"] for r in records)
    dead = sum(r["dead_count"] for r in records)
    co2 = sum(r["co2_kg"] for r in records)
    return {
        "title": request.args.get("title") or "GreenTrack 360 Plantation Report",
        "generatedAt": datetime.utcnow().isoformat(),
        "filters": {"dateFrom": date_from, "dateTo": date_to},
        "summary": {
            "totalRecords": len(records),
            "totalTreesPlanted": total_trees,
            "totalHealthy": healthy,
            "totalUnhealthy": unhealthy,
            "totalDead": dead,
            "survivalRate": round(((healthy + unhealthy) / total_trees) * 100, 1) if total_trees else 0,
            "estimatedCo2Kg": co2,
        },
        "records": records,
        "drives": drives,
        "savedReports": saved,
    }


@app.get("/api/reports")
def get_reports():
    return jsonify(query_report_data())


@app.post("/api/reports")
@require_auth(roles=["admin"])
def save_report_snapshot():
    d = request.get_json() or {}
    payload = query_report_data()
    code = f"RPT-{str(int(datetime.utcnow().timestamp()))[-6:]}"
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """INSERT INTO reports (report_code, title, drive_id, location_id, generated_by, date_from, date_to, total_trees, survival_rate, co2_kg, format)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (
            code,
            d.get("title") or "GreenTrack 360 Plantation Report",
            d.get("drive_id") or None,
            d.get("location_id") or None,
            request.user["id"],
            d.get("date_from") or None,
            d.get("date_to") or None,
            payload["summary"]["totalTreesPlanted"],
            payload["summary"]["survivalRate"],
            payload["summary"]["estimatedCo2Kg"],
            d.get("format") or "combined",
        ),
    )
    conn.commit()
    cur.execute("SELECT * FROM reports WHERE id=%s", (cur.lastrowid,))
    rpt = cur.fetchone()
    cur.close()
    conn.close()
    return jsonify({"report": rpt}), 201


@app.get("/api/reports/export/pdf")
def export_pdf():
    payload = query_report_data()
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    c.setFillColor(colors.HexColor("#14532d"))
    c.rect(0, h - 72, w, 72, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(40, h - 36, "GreenTrack 360 - Plantation Report")
    c.setFont("Helvetica", 10)
    c.drawString(40, h - 54, f"Generated: {payload['generatedAt']}")

    y = h - 104
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 12)
    s = payload["summary"]
    c.drawString(40, y, f"Trees: {s['totalTreesPlanted']} | Survival: {s['survivalRate']}% | Est. CO2: {s['estimatedCo2Kg']} kg")
    y -= 28
    c.setFont("Helvetica", 9)
    for r in payload["records"]:
        if y < 60:
            c.showPage()
            y = h - 50
        c.drawString(40, y, f"{r['record_code']} | {r['species']} | {r['location_name']} | {r['planted_date']} | {r['trees_planted']} trees | {r['co2_kg']} kg CO2")
        y -= 16
    c.save()
    buf.seek(0)
    return send_file(buf, mimetype="application/pdf", as_attachment=True, download_name="GreenTrack360_Report.pdf")


@app.get("/api/reports/export/excel")
def export_excel():
    payload = query_report_data()
    wb = Workbook()
    ws = wb.active
    ws.title = "Plantation Records"
    headers = ["Code", "Species", "Location", "Date", "Planted", "Healthy", "Unhealthy", "Dead", "Est CO2 (kg)"]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="14532D")
    for r in payload["records"]:
        ws.append([r["record_code"], r["species"], r["location_name"], r["planted_date"], r["trees_planted"], r["healthy_count"], r["unhealthy_count"], r["dead_count"], r["co2_kg"]])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(
        buf,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name="GreenTrack360_Report.xlsx",
    )


@app.post("/api/reports/<int:report_id>/drive")
@require_auth(roles=["admin"])
def save_drive_metadata(report_id):
    d = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        "UPDATE reports SET drive_file_id=%s, drive_folder_id=%s, drive_web_link=%s WHERE id=%s",
        (d.get("drive_file_id"), d.get("drive_folder_id"), d.get("drive_web_link"), report_id),
    )
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"ok": True})


# ============================
# CARBON OFFSET & ASSUMPTIONS ENDPOINTS
# ============================
def _aggregate_carbon_trees(tree_list):
    planted = len(tree_list)
    alive = sum(1 for t in tree_list if t["latest_verified_condition"] == "Healthy")
    attention = sum(1 for t in tree_list if t["latest_verified_condition"] == "Needs Attention")
    dead = sum(1 for t in tree_list if t["latest_verified_condition"] == "Not Surviving")
    unverified = planted - (alive + attention + dead)
    co2_kg = round(sum(float(t["estimated_annual_co2_kg"] or 0) for t in tree_list if t["latest_verified_condition"] == "Healthy"), 2)
    return {
        "totalTreesPlanted": planted,
        "aliveTrees": alive,
        "needsAttentionTrees": attention,
        "notSurvivingTrees": dead,
        "unverifiedTrees": unverified,
        "estimatedAnnualCo2Kg": co2_kg,
        "estimatedAnnualCo2Tonnes": round(co2_kg / 1000.0, 4),
    }


def build_carbon_summary_data(req_user=None):
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id FROM Trees WHERE id NOT IN (SELECT tree_id FROM Tree_Carbon_Offset)")
    missing = cur.fetchall()
    if missing:
        for m in missing:
            recalculate_tree_carbon_offset(cur, int(m["id"]), "auto_sync", skip_history=True)
        record_carbon_history_snapshot(cur, "auto_sync", notes="Synchronized unindexed tree carbon records")
        conn.commit()

    cur.execute(
        """SELECT tco.*, t.tree_name, t.planting_date, t.volunteer_id, t.location_name,
                  d.title AS drive_title, d.drive_code, d.drive_date,
                  u.name AS volunteer_name, u.organization AS volunteer_org
           FROM Tree_Carbon_Offset tco
           JOIN Trees t ON tco.tree_id = t.id
           JOIN Plantation_Drives d ON t.drive_id = d.id
           LEFT JOIN users u ON t.volunteer_id = u.id
           ORDER BY tco.tree_id ASC"""
    )
    unique_map = {}
    for r in cur.fetchall():
        tid = int(r["tree_id"])
        if tid not in unique_map:
            r["tree_id"] = tid
            r["drive_id"] = int(r["drive_id"])
            r["volunteer_id"] = int(r["volunteer_id"]) if r.get("volunteer_id") is not None else None
            r["annual_co2_kg"] = float(r.get("annual_co2_kg") or 0)
            r["estimated_annual_co2_kg"] = float(r.get("estimated_annual_co2_kg") or 0)
            r["planting_date"] = str(r.get("planting_date") or "")
            r["drive_date"] = str(r.get("drive_date") or "")
            if r.get("latest_monitoring_date"):
                r["latest_monitoring_date"] = str(r["latest_monitoring_date"])
            if r.get("calculation_date"):
                r["calculation_date"] = str(r["calculation_date"])
            unique_map[tid] = r
    unique_trees = list(unique_map.values())

    summary = _aggregate_carbon_trees(unique_trees)

    drive_map = {}
    for t in unique_trees:
        did = t["drive_id"]
        if did not in drive_map:
            drive_map[did] = {
                "drive_id": did,
                "drive_code": t["drive_code"],
                "drive_title": t["drive_title"],
                "location_name": t["location_name"],
                "drive_date": t["drive_date"],
                "total_planted": 0,
                "alive_trees": 0,
                "needs_attention_trees": 0,
                "not_surviving_trees": 0,
                "unverified_trees": 0,
                "estimated_annual_co2_kg": 0.0,
            }
        entry = drive_map[did]
        entry["total_planted"] += 1
        if t["latest_verified_condition"] == "Healthy":
            entry["alive_trees"] += 1
            entry["estimated_annual_co2_kg"] += t["estimated_annual_co2_kg"]
        elif t["latest_verified_condition"] == "Needs Attention":
            entry["needs_attention_trees"] += 1
        elif t["latest_verified_condition"] == "Not Surviving":
            entry["not_surviving_trees"] += 1
        else:
            entry["unverified_trees"] += 1
    by_drive = sorted(
        [
            {
                **d,
                "estimated_annual_co2_kg": round(d["estimated_annual_co2_kg"], 2),
                "estimated_annual_co2_tonnes": round(d["estimated_annual_co2_kg"] / 1000.0, 4),
            }
            for d in drive_map.values()
        ],
        key=lambda x: -x["estimated_annual_co2_kg"],
    )

    sp_map = {}
    for t in unique_trees:
        key = (t["species"], t["age_category"])
        if key not in sp_map:
            sp_map[key] = {
                "species": t["species"],
                "age_category": t["age_category"],
                "total_planted": 0,
                "alive_trees": 0,
                "needs_attention_trees": 0,
                "not_surviving_trees": 0,
                "annual_co2_kg_rate": t["annual_co2_kg"],
                "estimated_annual_co2_kg": 0.0,
                "source": t["rate_source"],
            }
        sp = sp_map[key]
        sp["total_planted"] += 1
        if t["latest_verified_condition"] == "Healthy":
            sp["alive_trees"] += 1
            sp["estimated_annual_co2_kg"] += t["estimated_annual_co2_kg"]
        elif t["latest_verified_condition"] == "Needs Attention":
            sp["needs_attention_trees"] += 1
        elif t["latest_verified_condition"] == "Not Surviving":
            sp["not_surviving_trees"] += 1
    by_species = sorted(
        [
            {
                **s,
                "estimated_annual_co2_kg": round(s["estimated_annual_co2_kg"], 2),
                "estimated_annual_co2_tonnes": round(s["estimated_annual_co2_kg"] / 1000.0, 4),
            }
            for s in sp_map.values()
        ],
        key=lambda x: -x["estimated_annual_co2_kg"],
    )

    cur.execute(
        """SELECT r.*, u.name AS updated_by_name
           FROM Carbon_Absorption_Rates r
           LEFT JOIN users u ON r.updated_by = u.id
           ORDER BY CASE WHEN r.species = 'Default' THEN 1 ELSE 0 END, r.species ASC,
                    CASE r.age_category WHEN 'Sapling' THEN 1 WHEN 'Young' THEN 2 ELSE 3 END"""
    )
    rates = cur.fetchall()
    for r in rates:
        r["annual_co2_kg"] = float(r["annual_co2_kg"])
        r["effective_date"] = str(r["effective_date"])

    cur.execute(
        """SELECT h.*, u.name AS recorded_by_name
           FROM Carbon_Offset_History h
           LEFT JOIN users u ON h.recorded_by = u.id
           ORDER BY h.id DESC LIMIT 40"""
    )
    history = cur.fetchall()
    for h in history:
        h["estimated_annual_co2_kg"] = float(h["estimated_annual_co2_kg"])
        h["estimated_annual_co2_tonnes"] = float(h["estimated_annual_co2_tonnes"])
        h["calculation_date"] = str(h["calculation_date"])

    cur.execute(
        """SELECT DISTINCT tmr.tree_id, u.organization
           FROM Tree_Monitoring_Records tmr
           JOIN users u ON tmr.volunteer_id = u.id
           WHERE u.organization IS NOT NULL AND TRIM(u.organization) != ''"""
    )
    tree_org_touch = {}
    for t in unique_trees:
        org = str(t.get("volunteer_org") or "").strip() or "Community Volunteers"
        tree_org_touch.setdefault(org, set()).add(t["tree_id"])
    for m in cur.fetchall():
        org = str(m.get("organization") or "").strip()
        if org:
            tree_org_touch.setdefault(org, set()).add(int(m["tree_id"]))

    owner_org_map = {}
    for t in unique_trees:
        org = str(t.get("volunteer_org") or "").strip() or "Community Volunteers"
        owner_org_map.setdefault(org, []).append(t)
    organisations = sorted(
        [
            {"organization": org_name, **_aggregate_carbon_trees(tlist)}
            for org_name, tlist in owner_org_map.items()
        ],
        key=lambda x: -x["estimatedAnnualCo2Kg"],
    )

    my_org = None
    if req_user:
        cur.execute("SELECT organization FROM users WHERE id=%s", (req_user["id"],))
        urow = cur.fetchone()
        user_org = str((urow or {}).get("organization") or "").strip()
        if user_org:
            touched = tree_org_touch.get(user_org, set())
            org_trees = [t for t in unique_trees if t["tree_id"] in touched]
            org_planted = [t for t in org_trees if str(t.get("volunteer_org") or "").strip().lower() == user_org.lower()]
            org_stats = _aggregate_carbon_trees(org_trees)
            od_map = {}
            for t in org_trees:
                did = t["drive_id"]
                if did not in od_map:
                    od_map[did] = {
                        "drive_id": did,
                        "drive_code": t["drive_code"],
                        "drive_title": t["drive_title"],
                        "location_name": t["location_name"],
                        "total_planted": 0,
                        "alive_trees": 0,
                        "needs_attention_trees": 0,
                        "not_surviving_trees": 0,
                        "estimated_annual_co2_kg": 0.0,
                    }
                de = od_map[did]
                de["total_planted"] += 1
                if t["latest_verified_condition"] == "Healthy":
                    de["alive_trees"] += 1
                    de["estimated_annual_co2_kg"] += t["estimated_annual_co2_kg"]
                elif t["latest_verified_condition"] == "Needs Attention":
                    de["needs_attention_trees"] += 1
                elif t["latest_verified_condition"] == "Not Surviving":
                    de["not_surviving_trees"] += 1
            my_org = {
                "organization": user_org,
                "totalTreesPlanted": len(org_planted),
                "totalUniqueTreesMonitored": org_stats["totalTreesPlanted"],
                "aliveTrees": org_stats["aliveTrees"],
                "needsAttentionTrees": org_stats["needsAttentionTrees"],
                "notSurvivingTrees": org_stats["notSurvivingTrees"],
                "estimatedAnnualCo2Kg": org_stats["estimatedAnnualCo2Kg"],
                "estimatedAnnualCo2Tonnes": org_stats["estimatedAnnualCo2Tonnes"],
                "byDrive": [{**d, "estimated_annual_co2_kg": round(d["estimated_annual_co2_kg"], 2)} for d in od_map.values()],
                "progressReport": [
                    {
                        "tree_id": t["tree_id"],
                        "tree_uid": t["tree_uid"],
                        "tree_name": t["tree_name"],
                        "species": t["species"],
                        "age_category": t["age_category"],
                        "drive_title": t["drive_title"],
                        "latest_verified_condition": t["latest_verified_condition"],
                        "latest_monitoring_date": t["latest_monitoring_date"],
                        "estimated_annual_co2_kg": t["estimated_annual_co2_kg"],
                    }
                    for t in org_trees
                ],
            }

    vol_map = {}
    for t in unique_trees:
        vid = t.get("volunteer_id") or 0
        if vid not in vol_map:
            vol_map[vid] = {
                "volunteer_id": vid,
                "volunteer_name": t.get("volunteer_name") or "Community Steward",
                "organization": t.get("volunteer_org") or "Community Volunteers",
                "trees_planted": 0,
                "alive_trees": 0,
                "needs_attention_trees": 0,
                "not_surviving_trees": 0,
                "estimated_annual_co2_kg": 0.0,
            }
        ve = vol_map[vid]
        ve["trees_planted"] += 1
        if t["latest_verified_condition"] == "Healthy":
            ve["alive_trees"] += 1
            ve["estimated_annual_co2_kg"] += t["estimated_annual_co2_kg"]
        elif t["latest_verified_condition"] == "Needs Attention":
            ve["needs_attention_trees"] += 1
        elif t["latest_verified_condition"] == "Not Surviving":
            ve["not_surviving_trees"] += 1
    by_volunteer = sorted(
        [
            {
                **v,
                "estimated_annual_co2_kg": round(v["estimated_annual_co2_kg"], 2),
                "estimated_annual_co2_tonnes": round(v["estimated_annual_co2_kg"] / 1000.0, 4),
            }
            for v in vol_map.values()
        ],
        key=lambda x: -x["estimated_annual_co2_kg"],
    )

    my_contribution = None
    if req_user:
        my_trees = [t for t in unique_trees if t.get("volunteer_id") == req_user["id"]]
        mc = _aggregate_carbon_trees(my_trees)
        my_contribution = {
            "treesPlanted": mc["totalTreesPlanted"],
            "aliveTrees": mc["aliveTrees"],
            "needsAttentionTrees": mc["needsAttentionTrees"],
            "notSurvivingTrees": mc["notSurvivingTrees"],
            "estimatedAnnualCo2Kg": mc["estimatedAnnualCo2Kg"],
            "estimatedAnnualCo2Tonnes": mc["estimatedAnnualCo2Tonnes"],
        }

    cur.close()
    conn.close()
    return {
        "disclaimer": CARBON_DISCLAIMER,
        "summary": summary,
        "byDrive": by_drive,
        "bySpecies": by_species,
        "byVolunteer": by_volunteer,
        "myContribution": my_contribution,
        "rates": rates,
        "history": history,
        "organisationSummary": {"organisations": organisations, "myOrganisation": my_org},
    }


@app.get("/api/carbon/summary")
def carbon_summary():
    user = current_user_optional()
    return jsonify(build_carbon_summary_data(user))


@app.get("/api/carbon/rates")
def carbon_rates():
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute(
        """SELECT r.*, u.name AS updated_by_name
           FROM Carbon_Absorption_Rates r
           LEFT JOIN users u ON r.updated_by = u.id
           ORDER BY CASE WHEN r.species = 'Default' THEN 1 ELSE 0 END, r.species ASC,
                    CASE r.age_category WHEN 'Sapling' THEN 1 WHEN 'Young' THEN 2 ELSE 3 END"""
    )
    rows = cur.fetchall()
    for r in rows:
        r["annual_co2_kg"] = float(r["annual_co2_kg"])
        r["effective_date"] = str(r["effective_date"])
    cur.close()
    conn.close()
    return jsonify({"rates": rows})


@app.route("/api/carbon/rates", methods=["POST", "PUT"])
@require_auth(roles=["admin"])
def upsert_carbon_rate():
    d = request.get_json() or {}
    species = str(d.get("species") or "").strip()
    age_cat = str(d.get("age_category") or "Sapling").strip()
    try:
        annual_kg = float(d.get("annual_co2_kg"))
    except (ValueError, TypeError):
        return jsonify({"error": "Annual CO2 rate must be a positive number."}), 400
    source = str(d.get("source") or "").strip()
    effective_date = str(d.get("effective_date") or datetime.utcnow().date()).strip()
    notes = str(d.get("notes") or "").strip() or None
    if not species or age_cat not in ("Sapling", "Young", "Mature") or annual_kg <= 0 or annual_kg > 1000 or not source:
        return jsonify({"error": "Valid species, age category, positive CO2 rate, and source are required."}), 400

    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id FROM Carbon_Absorption_Rates WHERE LOWER(species)=LOWER(%s) AND age_category=%s", (species, age_cat))
    existing = cur.fetchone()
    if existing:
        rate_id = int(existing["id"])
        cur.execute(
            "UPDATE Carbon_Absorption_Rates SET species=%s, annual_co2_kg=%s, source=%s, effective_date=%s, notes=%s, updated_by=%s WHERE id=%s",
            (species, annual_kg, source, effective_date, notes, request.user["id"], rate_id),
        )
    else:
        cur.execute(
            "INSERT INTO Carbon_Absorption_Rates (species, age_category, annual_co2_kg, source, effective_date, notes, updated_by) VALUES (%s,%s,%s,%s,%s,%s,%s)",
            (species, age_cat, annual_kg, source, effective_date, notes, request.user["id"]),
        )
        rate_id = cur.lastrowid
    recalculate_all_carbon_offsets(cur, "rate_updated", user_id=request.user["id"], notes=f"Updated {species} ({age_cat}) rate to {annual_kg} kg CO2/yr ({source})")
    conn.commit()
    cur.execute("SELECT * FROM Carbon_Absorption_Rates WHERE id=%s", (rate_id,))
    rate = cur.fetchone()
    if rate:
        rate["annual_co2_kg"] = float(rate["annual_co2_kg"])
        rate["effective_date"] = str(rate["effective_date"])
    cur.close()
    conn.close()
    return jsonify({"rate": rate, "summary": build_carbon_summary_data(request.user)})


@app.put("/api/carbon/rates/<int:rate_id>")
@require_auth(roles=["admin"])
def update_carbon_rate_by_id(rate_id):
    d = request.get_json() or {}
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM Carbon_Absorption_Rates WHERE id=%s", (rate_id,))
    existing = cur.fetchone()
    if not existing:
        cur.close()
        conn.close()
        return jsonify({"error": "Carbon absorption rate not found."}), 404
    annual_kg = float(d.get("annual_co2_kg", existing["annual_co2_kg"]))
    source = str(d.get("source", existing["source"])).strip()
    effective_date = str(d.get("effective_date", existing["effective_date"])).strip()
    notes = d.get("notes", existing["notes"])
    if annual_kg <= 0 or annual_kg > 1000 or not source:
        cur.close()
        conn.close()
        return jsonify({"error": "Valid positive CO2 rate and scientific source are required."}), 400
    cur.execute(
        "UPDATE Carbon_Absorption_Rates SET annual_co2_kg=%s, source=%s, effective_date=%s, notes=%s, updated_by=%s WHERE id=%s",
        (annual_kg, source, effective_date, notes, request.user["id"], rate_id),
    )
    recalculate_all_carbon_offsets(cur, "rate_updated", user_id=request.user["id"], notes=f"Updated {existing['species']} ({existing['age_category']}) rate to {annual_kg} kg CO2/yr")
    conn.commit()
    cur.execute("SELECT * FROM Carbon_Absorption_Rates WHERE id=%s", (rate_id,))
    rate = cur.fetchone()
    if rate:
        rate["annual_co2_kg"] = float(rate["annual_co2_kg"])
        rate["effective_date"] = str(rate["effective_date"])
    cur.close()
    conn.close()
    return jsonify({"rate": rate, "summary": build_carbon_summary_data(request.user)})


def _require_admin_header_or_query():
    auth = request.headers.get("Authorization", "")
    token = auth[7:] if auth.startswith("Bearer ") else (request.args.get("token") or "")
    if not token:
        return None, (jsonify({"error": "Admin authentication required."}), 401)
    try:
        user = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        if user.get("role") != "admin":
            return None, (jsonify({"error": "Access denied. Admin role required."}), 403)
        return user, None
    except Exception:
        return None, (jsonify({"error": "Invalid or expired session token."}), 401)


@app.get("/api/carbon/reports/export/pdf")
def export_carbon_pdf():
    _, err_resp = _require_admin_header_or_query()
    if err_resp:
        return err_resp
    data = build_carbon_summary_data(None)
    s = data["summary"]
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    c.setFillColor(colors.HexColor("#14532d"))
    c.rect(0, h - 76, w, 76, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 17)
    c.drawString(40, h - 36, request.args.get("title") or "GreenTrack 360 Annual Carbon Offset Estimate Report")
    c.setFont("Helvetica", 9)
    c.drawString(40, h - 56, f"Generated: {datetime.utcnow().isoformat()}Z | Verified Healthy Trees Only")

    y = h - 102
    c.setFillColor(colors.HexColor("#92400e"))
    c.setFont("Helvetica-Oblique", 8.5)
    c.drawString(40, y, data["disclaimer"][:110])
    y -= 24
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(40, y, f"Planted: {s['totalTreesPlanted']} | Alive (Healthy): {s['aliveTrees']} | Attention: {s['needsAttentionTrees']} | Not Surviving: {s['notSurvivingTrees']}")
    y -= 18
    c.drawString(40, y, f"Estimated Annual CO2 Offset: {s['estimatedAnnualCo2Kg']} kg/yr ({s['estimatedAnnualCo2Tonnes']} tonnes/yr)")
    y -= 26
    c.setFont("Helvetica-Bold", 10)
    c.drawString(40, y, "By Plantation Drive:")
    y -= 16
    c.setFont("Helvetica", 9)
    for d in data["byDrive"]:
        if y < 60:
            c.showPage()
            y = h - 50
        c.drawString(40, y, f"{d['drive_title']} ({d['drive_code']}) | Planted: {d['total_planted']} | Alive: {d['alive_trees']} | {d['estimated_annual_co2_kg']} kg/yr")
        y -= 14
    y -= 10
    c.setFont("Helvetica-Bold", 10)
    c.drawString(40, y, "By Species & Age Category:")
    y -= 16
    c.setFont("Helvetica", 9)
    for sp in data["bySpecies"]:
        if y < 60:
            c.showPage()
            y = h - 50
        c.drawString(40, y, f"{sp['species']} ({sp['age_category']}) | Alive: {sp['alive_trees']} @ {sp['annual_co2_kg_rate']} kg/yr | {sp['estimated_annual_co2_kg']} kg/yr")
        y -= 14
    c.save()
    buf.seek(0)
    return send_file(buf, mimetype="application/pdf", as_attachment=True, download_name="GreenTrack360_Carbon_Offset_Report.pdf")


@app.get("/api/carbon/reports/export/excel")
def export_carbon_excel():
    _, err_resp = _require_admin_header_or_query()
    if err_resp:
        return err_resp
    data = build_carbon_summary_data(None)
    s = data["summary"]
    wb = Workbook()
    ws = wb.active
    ws.title = "Carbon Offset Summary"
    ws.append(["GreenTrack 360 Annual Carbon Offset Estimate Report"])
    ws.append(["Generated At", datetime.utcnow().isoformat() + "Z"])
    ws.append(["Disclaimer", data["disclaimer"]])
    ws.append([])
    ws.append(["Total Trees Planted", s["totalTreesPlanted"]])
    ws.append(["Trees Currently Alive (Healthy)", s["aliveTrees"]])
    ws.append(["Trees Needing Attention (Excluded)", s["needsAttentionTrees"]])
    ws.append(["Trees Not Surviving (Excluded)", s["notSurvivingTrees"]])
    ws.append(["Estimated Annual CO2 Offset (kg/year)", s["estimatedAnnualCo2Kg"]])
    ws.append(["Estimated Annual CO2 Offset (tonnes/year)", s["estimatedAnnualCo2Tonnes"]])

    ws2 = wb.create_sheet("By Plantation Drive")
    ws2.append(["Drive Code", "Plantation Drive", "Location", "Planted", "Alive", "Needs Attention", "Not Surviving", "Est. CO2 (kg/yr)", "Est. CO2 (t/yr)"])
    for cell in ws2[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="14532D")
    for d in data["byDrive"]:
        ws2.append([d["drive_code"], d["drive_title"], d["location_name"], d["total_planted"], d["alive_trees"], d["needs_attention_trees"], d["not_surviving_trees"], d["estimated_annual_co2_kg"], d["estimated_annual_co2_tonnes"]])

    ws3 = wb.create_sheet("By Species & Assumptions")
    ws3.append(["Species", "Age Category", "Alive Trees", "Rate (kg/tree/yr)", "Est. CO2 (kg/yr)", "Scientific Source"])
    for cell in ws3[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="14532D")
    for sp in data["bySpecies"]:
        ws3.append([sp["species"], sp["age_category"], sp["alive_trees"], sp["annual_co2_kg_rate"], sp["estimated_annual_co2_kg"], sp["source"]])

    ws4 = wb.create_sheet("Calculation History")
    ws4.append(["Date", "Trigger Event", "Planted", "Alive", "Est. CO2 (kg/yr)", "Est. CO2 (t/yr)", "Notes"])
    for h_row in data["history"]:
        ws4.append([h_row["calculation_date"], h_row["trigger_event"], h_row["total_trees_planted"], h_row["alive_trees_count"], h_row["estimated_annual_co2_kg"], h_row["estimated_annual_co2_tonnes"], h_row.get("notes") or ""])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(
        buf,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name="GreenTrack360_Carbon_Offset_Report.xlsx",
    )


@app.get("/api/reports/export/csv")
def export_reports_csv():
    import csv
    report_type = request.args.get("report_type", "all")
    payload = query_report_data()
    buf = io.StringIO()
    writer = csv.writer(buf)
    if report_type == "drives":
        writer.writerow(["Drive Title", "Date", "Status", "Location", "Target Trees", "Monitored Trees", "Volunteer Count", "Volunteers"])
        for d in payload["drives"]:
            writer.writerow([d["title"], d["drive_date"], d["status"], d["location_name"], d["target_trees"], d["trees_monitored"], d["volunteer_count"], d.get("volunteers", "")])
    else:
        writer.writerow(["Record Code", "Species", "Drive", "Location", "Date", "Trees Planted", "Healthy", "Needs Attention", "Dead", "Growth Stage", "Organization", "Est CO2 (kg)"])
        for r in payload["records"]:
            writer.writerow([r["record_code"], r["species"], r.get("drive_title") or "", r["location_name"], r["planted_date"], r["trees_planted"], r["healthy_count"], r["unhealthy_count"], r["dead_count"], r["growth_stage"], r["organization"], r["co2_kg"]])
    out = io.BytesIO(buf.getvalue().encode("utf-8"))
    return send_file(out, mimetype="text/csv; charset=utf-8", as_attachment=True, download_name=f"GreenTrack360_{report_type}_Report.csv")


@app.get("/api/carbon/reports/export/csv")
def export_carbon_csv():
    import csv
    _, err_resp = _require_admin_header_or_query()
    if err_resp:
        return err_resp
    data = build_carbon_summary_data(None)
    s = data["summary"]
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Section", "Name / Species", "Category / Code", "Trees Planted", "Verified Alive", "Est. Annual CO2 (kg)", "Est. Annual CO2 (tonnes)", "Source / Notes"])
    writer.writerow(["Summary", "Verified Living Trees Total", "All Drives", s["totalTreesPlanted"], s["aliveTrees"], s["estimatedAnnualCo2Kg"], s["estimatedAnnualCo2Tonnes"], data["disclaimer"]])
    for d in data["byDrive"]:
        writer.writerow(["By Drive", d["drive_title"], d["drive_code"], d["total_planted"], d["alive_trees"], d["estimated_annual_co2_kg"], d["estimated_annual_co2_tonnes"], d["location_name"]])
    for sp in data["bySpecies"]:
        writer.writerow(["By Species", sp["species"], sp["age_category"], sp["total_planted"], sp["alive_trees"], sp["estimated_annual_co2_kg"], sp["estimated_annual_co2_tonnes"], sp["source"]])
    out = io.BytesIO(buf.getvalue().encode("utf-8"))
    return send_file(out, mimetype="text/csv; charset=utf-8", as_attachment=True, download_name="GreenTrack360_Carbon_Offset_Report.csv")


@app.post("/api/auth/forgot-password")
def forgot_password():
    body = request.get_json(silent=True) or {}
    clean_email = str(body.get("email") or "").strip().lower()
    if "@" not in clean_email or "." not in clean_email:
        return jsonify({"error": "Please enter a valid email address."}), 400
    return jsonify({
        "ok": True,
        "message": f"If an account exists for {clean_email}, password recovery instructions have been queued. Contact your GreenTrack 360 administrator for immediate credential assistance.",
    })


@app.get("/api/notifications")
@require_auth
def get_notifications():
    user = request.user
    is_admin = user["role"] == "admin"
    conn = get_db()
    cur = conn.cursor(dictionary=True)
    items = []
    cur.execute(
        f"""SELECT id, drive_code, title, drive_date, location_name, status, created_at
            FROM Plantation_Drives {'' if is_admin else "WHERE status = 'published'"}
            ORDER BY id DESC LIMIT 8"""
    )
    for d in cur.fetchall():
        items.append({
            "id": f"drive-{d['id']}",
            "category": "drive",
            "title": f"Plantation Drive: {d['title']}",
            "message": f"{d['drive_code']} at {d['location_name']} scheduled for {d['drive_date']} ({d['status']}).",
            "timestamp": str(d.get("created_at") or d["drive_date"]),
            "tab": "drives",
            "severity": "info",
        })
    cur.close()
    conn.close()
    items.sort(key=lambda x: str(x["timestamp"]), reverse=True)
    return jsonify({"notifications": items[:25]})


@app.get("/api/download-zip")
def download_zip():
    zip_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "GreenTrack360_Remove_Personal_Carbon_Offset.zip"))
    if not os.path.exists(zip_path):
        return jsonify({"error": "Project ZIP package not yet built."}), 404
    return send_file(zip_path, as_attachment=True, download_name="GreenTrack360_Remove_Personal_Carbon_Offset.zip")


@app.errorhandler(404)
def handle_404(err):
    if request.path.startswith("/api/"):
        return jsonify({"success": False, "error": f"API endpoint not found: {request.method} {request.path}"}), 404
    return err


@app.errorhandler(405)
def handle_405(err):
    if request.path.startswith("/api/"):
        return jsonify({"success": False, "error": f"Method {request.method} not allowed for {request.path}"}), 405
    return err


@app.errorhandler(500)
def handle_500(err):
    if request.path.startswith("/api/"):
        return jsonify({"success": False, "error": "Internal backend error occurred."}), 500
    return err


@app.after_request
def add_api_no_cache_headers(response):
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return response


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=True)
