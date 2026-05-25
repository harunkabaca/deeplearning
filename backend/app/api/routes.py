from fastapi import APIRouter, HTTPException, Header, Depends
import jwt
import time
from pydantic import BaseModel

from app.models.schemas import LoginCredentials, MoveRequest
from app.services.agroedu_service import agroedu_manager
from app.core.config import settings
from app.core.database import get_db_connection, hash_password
from app.services.ai_vision import vision_detector
from app.services.ai_cognition import cognition_agent
from app.services.ai_patrol import patrol_agent
import json

router = APIRouter()

class UserWrapper(BaseModel):
    user: LoginCredentials

class PointCreate(BaseModel):
    pointer_type: str
    name: str = None
    x: float
    y: float
    z: float = 0.0
    radius: float
    depth: float = 0.0
    openfarm_slug: str = None
    plant_stage: str = "planted"

class PointUpdate(BaseModel):
    x: float
    y: float
    z: float
    radius: float
    depth: float
    plant_stage: str

def generate_custom_jwt(email: str, device_serial: str) -> dict:
    """Robot ve arayüz için geçerli yerel JWT token'ı oluşturur."""
    broker_host = settings.MQTT_BROKER
    # Mosquitto için ws portu 9001'dir
    mqtt_ws = f"ws://{broker_host}:9001/ws"
    
    token_payload = {
        "sub": email,
        "bot": device_serial,
        "iss": settings.CLOUD_URL,
        "exp": int(time.time()) + (365 * 24 * 3600), # 1 yıllık geçerlilik
        "mqtt": broker_host,
        "mqtt_ws": mqtt_ws
    }
    
    encoded = jwt.encode(token_payload, "agrobot_gizli_anahtar", algorithm="HS256")
    
    return {
        "token": {
            "encoded": encoded,
            "unencoded": token_payload
        }
    }

def get_current_device_id(authorization: str = Header(None)) -> int:
    """
    İstek başlığındaki JWT token'ını doğrulayıp aktif cihaz ID'sini döner.
    Geliştirici Koruması: Token yoksa veya geçersizse yerel testleri bozmamak için varsayılan cihaz 1'i seçer.
    """
    if not authorization or not authorization.startswith("Bearer "):
        return 1
    try:
        token = authorization.split(" ")[1]
        payload = jwt.decode(token, "agrobot_gizli_anahtar", algorithms=["HS256"])
        device_serial = payload.get("bot")
        if not device_serial:
            return 1
            
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM devices WHERE serial_number = ?", (device_serial,))
        row = cursor.fetchone()
        conn.close()
        
        if row:
            return row["id"]
        return 1
    except Exception as e:
        print(f"⚠️ [JWT UYARISI] Token doğrulanamadı, varsayılan cihaz 1 seçiliyor: {e}")
        return 1

@router.post("/login")
def login(creds: LoginCredentials):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        # 1. Kullanıcıyı ve şifresini yerel veritabanında doğrula
        cursor.execute("SELECT * FROM users WHERE email = ?", (creds.email,))
        user = cursor.fetchone()
        
        if not user or user["password_hash"] != hash_password(creds.password):
            conn.close()
            raise HTTPException(401, "invalid")
        
        # 2. Kullanıcıya bağlı cihazı bul
        cursor.execute("""
            SELECT d.serial_number 
            FROM devices d 
            JOIN user_devices ud ON d.id = ud.device_id 
            WHERE ud.user_id = ?
        """, (user["id"],))
        device = cursor.fetchone()
        
        conn.close()
        
        if not device:
            raise HTTPException(401, "invalid")
        
        device_id = device["serial_number"]
        print(f"🔑 Giriş Başarılı: {creds.email} -> Cihaz: {device_id}")
        
        # 3. Özel JWT Token oluştur
        token_data = generate_custom_jwt(creds.email, device_id)
        encoded_token = token_data["token"]["encoded"]
        mqtt_ws = token_data["token"]["unencoded"]["mqtt_ws"]
        mqtt_host = token_data["token"]["unencoded"]["mqtt"]
        
        # 4. FastAPI Backend Köprüsünü (MQTT) Yerel Broker'a Bağla
        try:
            agroedu_manager.setup_mqtt(
                encoded_token,
                device_id,
                mqtt_ws,
                mqtt_host
            )
        except Exception as mqtt_err:
            print(f"⚠️ [MQTT UYARISI] Yerel broker baglantisi kurulamadi. Arayuz cevrimdisi modda aciliyor: {mqtt_err}")
        
        return token_data
        
    except HTTPException as he:
        raise he
    except Exception as e:
        print("LOGIN ERROR:", e)
        raise HTTPException(500, str(e))

@router.post("/api/tokens")
def get_robot_token(payload: UserWrapper):
    """
    Fiziksel robotun (Raspberry Pi / FBOS) buluta bağlandığında 
    token alabilmesi için kullanılan resmi FarmBot endpoint'inin yerel simülasyonu.
    """
    try:
        creds = payload.user
        conn = get_db_connection()
        cursor = conn.cursor()
        
        cursor.execute("SELECT * FROM users WHERE email = ?", (creds.email,))
        user = cursor.fetchone()
        
        if not user or user["password_hash"] != hash_password(creds.password):
            conn.close()
            raise HTTPException(401, "Cihaz yetkilendirmesi başarısız!")
            
        cursor.execute("""
            SELECT d.serial_number 
            FROM devices d 
            JOIN user_devices ud ON d.id = ud.device_id 
            WHERE ud.user_id = ?
        """, (user["id"],))
        device = cursor.fetchone()
        
        conn.close()
        
        if not device:
            raise HTTPException(404, "Cihaz bulunamadı!")
            
        return generate_custom_jwt(creds.email, device["serial_number"])
        
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/register")
def register_user_and_device(email: str, password: str, serial_number: str):
    """Adminler ve teknik ekip için yeni müşteri/cihaz kayıt endpoint'i."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        # Kullanıcı ekle
        password_hash = hash_password(password)
        try:
            cursor.execute("INSERT INTO users (email, password_hash) VALUES (?, ?)", (email, password_hash))
            conn.commit()
        except sqlite3.IntegrityError:
            pass # Zaten varsa devam et
            
        cursor.execute("SELECT id FROM users WHERE email = ?", (email,))
        user_id = cursor.fetchone()["id"]
        
        # Cihaz ekle
        try:
            cursor.execute("INSERT INTO devices (serial_number, device_secret) VALUES (?, ?)", (serial_number, "secret"))
            conn.commit()
        except sqlite3.IntegrityError:
            pass # Zaten varsa devam et
            
        cursor.execute("SELECT id FROM devices WHERE serial_number = ?", (serial_number,))
        device_id = cursor.fetchone()["id"]
        
        # Eşle
        try:
            cursor.execute("INSERT INTO user_devices (user_id, device_id) VALUES (?, ?)", (user_id, device_id))
            conn.commit()
        except sqlite3.IntegrityError:
            pass
            
        conn.close()
        return {"status": "success", "message": f"{email} kullanıcısı {serial_number} cihazı ile eşleştirildi!"}
        
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/move/absolute")
def move_abs(req: MoveRequest, device_id: int = Depends(get_current_device_id)):
    try:
        agroedu_manager.move_absolute(
            device_id,
            req.x,
            req.y,
            req.z,
            req.speed
        )
        return {"status": "ok"}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.get("/bot/position")
def get_position(device_id: int = Depends(get_current_device_id)):
    return agroedu_manager.get_position(device_id)

@router.post("/control/stop")
def stop_robot(device_id: int = Depends(get_current_device_id)):
    agroedu_manager.emergency_stop(device_id)
    return {"status": "emergency_stop_triggered"}

@router.post("/control/unlock")
def unlock_robot(device_id: int = Depends(get_current_device_id)):
    agroedu_manager.emergency_unlock(device_id)
    return {"status": "emergency_unlock_triggered"}

import subprocess

@router.post("/api/scan/start")
def start_autonomous_scan():
    try:
        # Run edge_worker.py in the background
        subprocess.Popen(["python", "edge_worker.py"], cwd="/app")
        return {"status": "success", "message": "Otonom tarama başlatıldı (Edge Worker)"}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/control/pin")
def control_pin(pin: int, value: int, device_id: int = Depends(get_current_device_id)):
    agroedu_manager.toggle_pin(device_id, pin, value)
    return {"status": "success", "pin": pin, "value": value}

@router.post("/move/relative")
def move_rel(x: float = 0, y: float = 0, z: float = 0, device_id: int = Depends(get_current_device_id)):
    agroedu_manager.move_relative(device_id, x, y, z)
    return {"status": "moving_relative"}

@router.post('/control/home')
def go_home(axis: str = 'all', device_id: int = Depends(get_current_device_id)):
    agroedu_manager.home(device_id, axis)
    return {'status': 'homing_started', 'axis': axis}

@router.post('/control/find_home')
def find_home(axis: str = 'all', device_id: int = Depends(get_current_device_id)):
    agroedu_manager.find_home(device_id, axis)
    return {'status': 'find_home_started', 'axis': axis}

@router.get('/test')
def test_backend():
    return {"status": "backend_is_running"}

from fastapi import BackgroundTasks
import time
import json

def simulate_sequence_execution(sequence_id: int, device_id: int):
    conn = get_db_connection()
    c = conn.cursor()
    c.execute("SELECT body FROM sequences WHERE id = ?", (sequence_id,))
    seq = c.fetchone()
    if not seq or not seq['body']:
        conn.close()
        return
        
    try:
        body = json.loads(seq['body'])
        if isinstance(body, str):
            body = json.loads(body) # Double encoded sometimes
    except:
        body = []
        
    print(f"🤖 [SİMÜLASYON] Sequence {sequence_id} başlatıldı. Adım sayısı: {len(body)}")
    for step in body:
        if step.get('kind') == 'move_absolute':
            args = step.get('args', {})
            # LLM outputs might differ, handle both formats
            if 'location' in args:
                x = args['location'].get('args', {}).get('x', 0)
                y = args['location'].get('args', {}).get('y', 0)
                z = args['location'].get('args', {}).get('z', 0)
            else:
                x = args.get('x', 0)
                y = args.get('y', 0)
                z = args.get('z', 0)
                
            print(f"   📍 Gidiliyor -> X:{x} Y:{y} Z:{z}")
            # Robotu hareket ettir (Arayüzde canlı görünür)
            if device_id not in agroedu_manager.states:
                agroedu_manager.states[device_id] = {}
            agroedu_manager.states[device_id].update({"x": x, "y": y, "z": z, "status": "Çalışıyor"})
            
            # Hastalıklı bitkiyi iyileştir (Weeder simülasyonu)
            c.execute("UPDATE points SET plant_stage = 'planted' WHERE x = ? AND y = ?", (float(x), float(y)))
            conn.commit()
            
            time.sleep(2) # 2 saniye bekle
    print(f"🏁 [SİMÜLASYON] Sequence {sequence_id} tamamlandı.")
    conn.close()

@router.post('/control/execute_sequence/{sequence_id}')
def execute_sequence(sequence_id: int, background_tasks: BackgroundTasks, device_id: int = Depends(get_current_device_id)):
    try:
        print(f"🚀 Backend: Sekans çalıştırma isteği alındı: {sequence_id} (Cihaz: {device_id})")
        agroedu_manager.execute_sequence(device_id, sequence_id)
        background_tasks.add_task(simulate_sequence_execution, sequence_id, device_id)
        return {'status': 'sequence_executed', 'sequence_id': sequence_id}
    except Exception as e:
        print(f"❌ Backend Hatası: {str(e)}")
        raise HTTPException(500, str(e))

@router.get("/api/points")
def get_points(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM points WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        points_list = []
        for r in rows:
            points_list.append({
                "id": r["id"],
                "pointer_type": r["pointer_type"],
                "name": r["name"],
                "x": r["x"],
                "y": r["y"],
                "z": r["z"],
                "radius": r["radius"],
                "depth": r["depth"],
                "openfarm_slug": r["openfarm_slug"],
                "plant_stage": r["plant_stage"],
                "latest_image_url": r["latest_image_url"] if "latest_image_url" in r.keys() else None,
                "treatment_sequence_id": r["treatment_sequence_id"] if "treatment_sequence_id" in r.keys() else None
            })
        return points_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/points")
def create_point(payload: PointCreate, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO points (device_id, pointer_type, name, x, y, z, radius, depth, openfarm_slug, plant_stage)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            device_id,
            payload.pointer_type,
            payload.name,
            payload.x,
            payload.y,
            payload.z,
            payload.radius,
            payload.depth,
            payload.openfarm_slug,
            payload.plant_stage
        ))
        conn.commit()
        point_id = cursor.lastrowid
        
        cursor.execute("SELECT * FROM points WHERE id = ? AND device_id = ?", (point_id, device_id))
        row = cursor.fetchone()
        conn.close()
        
        return {
            "id": row["id"],
            "pointer_type": row["pointer_type"],
            "name": row["name"],
            "x": row["x"],
            "y": row["y"],
            "z": row["z"],
            "radius": row["radius"],
            "depth": row["depth"],
            "openfarm_slug": row["openfarm_slug"],
            "plant_stage": row["plant_stage"]
        }
    except Exception as e:
        raise HTTPException(500, str(e))

@router.put("/api/points/{point_id}")
def update_point(point_id: int, payload: PointUpdate, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE points 
            SET x = ?, y = ?, z = ?, radius = ?, depth = ?, plant_stage = ?
            WHERE id = ? AND device_id = ?
        """, (
            payload.x,
            payload.y,
            payload.z,
            payload.radius,
            payload.depth,
            payload.plant_stage,
            point_id,
            device_id
        ))
        conn.commit()
        
        cursor.execute("SELECT * FROM points WHERE id = ? AND device_id = ?", (point_id, device_id))
        row = cursor.fetchone()
        conn.close()
        
        if not row:
            raise HTTPException(404, "Point not found")
            
        return {
            "id": row["id"],
            "pointer_type": row["pointer_type"],
            "name": row["name"],
            "x": row["x"],
            "y": row["y"],
            "z": row["z"],
            "radius": row["radius"],
            "depth": row["depth"],
            "openfarm_slug": row["openfarm_slug"],
            "plant_stage": row["plant_stage"]
        }
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/points/{point_id}")
def delete_point(point_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM points WHERE id = ? AND device_id = ?", (point_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Point {point_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

LOCAL_CROPS = [
    {
        "id": "lettuce",
        "type": "crops",
        "attributes": {
            "name": "Marul (Lettuce)",
            "slug": "lettuce",
            "main_image_path": ""
        }
    },
    {
        "id": "tomato",
        "type": "crops",
        "attributes": {
            "name": "Domates (Tomato)",
            "slug": "tomato",
            "main_image_path": ""
        }
    },
    {
        "id": "strawberry",
        "type": "crops",
        "attributes": {
            "name": "Çilek (Strawberry)",
            "slug": "strawberry",
            "main_image_path": ""
        }
    },
    {
        "id": "carrot",
        "type": "crops",
        "attributes": {
            "name": "Havuç (Carrot)",
            "slug": "carrot",
            "main_image_path": ""
        }
    },
    {
        "id": "cucumber",
        "type": "crops",
        "attributes": {
            "name": "Salatalık (Cucumber)",
            "slug": "cucumber",
            "main_image_path": ""
        }
    },
    {
        "id": "pepper",
        "type": "crops",
        "attributes": {
            "name": "Biber (Pepper)",
            "slug": "pepper",
            "main_image_path": ""
        }
    },
    {
        "id": "broccoli",
        "type": "crops",
        "attributes": {
            "name": "Brokoli (Broccoli)",
            "slug": "broccoli",
            "main_image_path": ""
        }
    },
    {
        "id": "potato",
        "type": "crops",
        "attributes": {
            "name": "Patates (Potato)",
            "slug": "potato",
            "main_image_path": ""
        }
    },
    {
        "id": "corn",
        "type": "crops",
        "attributes": {
            "name": "Mısır (Corn)",
            "slug": "corn",
            "main_image_path": ""
        }
    },
    {
        "id": "mint",
        "type": "crops",
        "attributes": {
            "name": "Nane (Mint)",
            "slug": "mint",
            "main_image_path": ""
        }
    },
    {
        "id": "basil",
        "type": "crops",
        "attributes": {
            "name": "Fesleğen (Basil)",
            "slug": "basil",
            "main_image_path": ""
        }
    }
]

@router.get("/api/openfarm/crops")
def proxy_openfarm_crops(filter: str = ""):
    """OpenFarm servisinin kapanmasindan ötürü, yerel yuksek kaliteli bitki arama veritabani."""
    if not filter:
        return {"data": LOCAL_CROPS}
    
    query = filter.lower()
    matches = []
    for crop in LOCAL_CROPS:
        name = crop["attributes"]["name"].lower()
        slug = crop["attributes"]["slug"].lower()
        if query in name or query in slug:
            matches.append(crop)
            
    return {"data": matches}

# ----------------------------------------------------
# LOCAL SAAS OPERATIONAL RESOURCE ENDPOINTS
# ----------------------------------------------------

class SequenceCreate(BaseModel):
    name: str
    color: str = 'gray'
    body: list = []

@router.get("/api/sequences")
def get_sequences(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sequences WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        import json
        seq_list = []
        for r in rows:
            try:
                body_parsed = json.loads(r["body"])
            except:
                body_parsed = []
            seq_list.append({
                "id": r["id"],
                "name": r["name"],
                "color": r["color"],
                "body": body_parsed,
                "created_at": r["created_at"],
                "updated_at": r["updated_at"]
            })
        return seq_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/sequences")
def create_sequence(payload: SequenceCreate, device_id: int = Depends(get_current_device_id)):
    try:
        import json
        conn = get_db_connection()
        cursor = conn.cursor()
        body_str = json.dumps(payload.body)
        cursor.execute("""
            INSERT INTO sequences (device_id, name, color, body)
            VALUES (?, ?, ?, ?)
        """, (device_id, payload.name, payload.color, body_str))
        conn.commit()
        seq_id = cursor.lastrowid
        
        cursor.execute("SELECT * FROM sequences WHERE id = ? AND device_id = ?", (seq_id, device_id))
        row = cursor.fetchone()
        conn.close()
        
        return {
            "id": row["id"],
            "name": row["name"],
            "color": row["color"],
            "body": payload.body,
            "created_at": row["created_at"],
            "updated_at": row["updated_at"]
        }
    except Exception as e:
        raise HTTPException(500, str(e))

@router.put("/api/sequences/{sequence_id}")
def update_sequence(sequence_id: int, payload: SequenceCreate, device_id: int = Depends(get_current_device_id)):
    try:
        import json
        conn = get_db_connection()
        cursor = conn.cursor()
        body_str = json.dumps(payload.body)
        cursor.execute("""
            UPDATE sequences
            SET name = ?, color = ?, body = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND device_id = ?
        """, (payload.name, payload.color, body_str, sequence_id, device_id))
        conn.commit()
        
        cursor.execute("SELECT * FROM sequences WHERE id = ? AND device_id = ?", (sequence_id, device_id))
        row = cursor.fetchone()
        conn.close()
        
        if not row:
            raise HTTPException(404, "Sequence not found")
            
        return {
            "id": row["id"],
            "name": row["name"],
            "color": row["color"],
            "body": payload.body,
            "created_at": row["created_at"],
            "updated_at": row["updated_at"]
        }
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/sequences/{sequence_id}")
def delete_sequence(sequence_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM sequences WHERE id = ? AND device_id = ?", (sequence_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Sequence {sequence_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- REGIMENS -----------------
@router.get("/api/regimens")
def get_regimens(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM regimens WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        reg_list = []
        for r in rows:
            reg_list.append({
                "id": r["id"],
                "name": r["name"],
                "color": r["color"],
                "created_at": r["created_at"]
            })
        return reg_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/regimens/{regimen_id}")
def delete_regimen(regimen_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM regimens WHERE id = ? AND device_id = ?", (regimen_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Regimen {regimen_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- FARM EVENTS -----------------
class FarmEventCreate(BaseModel):
    executable_type: str
    executable_id: int
    start_time: str

@router.get("/api/farm_events")
def get_farm_events(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM farm_events WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        events_list = []
        for r in rows:
            events_list.append({
                "id": r["id"],
                "executable_type": r["executable_type"],
                "executable_id": r["executable_id"],
                "start_time": r["start_time"]
            })
        return events_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/farm_events")
def create_farm_event(payload: FarmEventCreate, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO farm_events (device_id, executable_type, executable_id, start_time)
            VALUES (?, ?, ?, ?)
        """, (device_id, payload.executable_type, payload.executable_id, payload.start_time))
        conn.commit()
        event_id = cursor.lastrowid
        
        cursor.execute("SELECT * FROM farm_events WHERE id = ? AND device_id = ?", (event_id, device_id))
        row = cursor.fetchone()
        conn.close()
        
        return {
            "id": row["id"],
            "executable_type": row["executable_type"],
            "executable_id": row["executable_id"],
            "start_time": row["start_time"]
        }
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/farm_events/{event_id}")
def delete_farm_event(event_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM farm_events WHERE id = ? AND device_id = ?", (event_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Farm event {event_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- TOOLS -----------------
@router.get("/api/tools")
def get_tools(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM tools WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        tools_list = []
        for r in rows:
            tools_list.append({
                "id": r["id"],
                "name": r["name"],
                "x": r["x"],
                "y": r["y"],
                "z": r["z"]
            })
        return tools_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/tools/{tool_id}")
def delete_tool(tool_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM tools WHERE id = ? AND device_id = ?", (tool_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Tool {tool_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- SENSORS -----------------
@router.get("/api/sensors")
def get_sensors(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sensors WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        sensors_list = []
        for r in rows:
            sensors_list.append({
                "id": r["id"],
                "name": r["name"],
                "x": r["x"],
                "y": r["y"],
                "z": r["z"]
            })
        return sensors_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/sensors/{sensor_id}")
def delete_sensor(sensor_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM sensors WHERE id = ? AND device_id = ?", (sensor_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Sensor {sensor_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- IMAGES -----------------
@router.get("/api/images")
def get_images(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM images WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        images_list = []
        for r in rows:
            images_list.append({
                "id": r["id"],
                "name": r["name"],
                "url": r["url"],
                "analysis_result": r["analysis_result"] if "analysis_result" in r.keys() else None,
                "confidence_score": r["confidence_score"] if "confidence_score" in r.keys() else None,
                "treatment_sequence_id": r["treatment_sequence_id"] if "treatment_sequence_id" in r.keys() else None
            })
        return images_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/images/{image_id}")
def delete_image(image_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM images WHERE id = ? AND device_id = ?", (image_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Image {image_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- LOGS -----------------
@router.get("/api/logs")
def get_logs(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM logs WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        logs_list = []
        for r in rows:
            logs_list.append({
                "id": r["id"],
                "name": r["name"],
                "created_at": r["created_at"]
            })
        return logs_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/logs/{log_id}")
def delete_log(log_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM logs WHERE id = ? AND device_id = ?", (log_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Log {log_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/images/{image_id}/analyze")
def analyze_image(image_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM images WHERE id = ? AND device_id = ?", (image_id, device_id))
        row = cursor.fetchone()
        if not row:
            conn.close()
            raise HTTPException(404, "Image not found")
        
        # Yapay Zeka servisini çağır (Vision)
        result = vision_detector.analyze_image(image_id, row["url"])
        
        # Eğer bir hastalık tespit edildiyse LLM (Cognition) servisine yolla
        treatment_seq_id = row["treatment_sequence_id"] if "treatment_sequence_id" in row.keys() else None
        
        if result["analysis_result"]:
            # LLM reçete üretiyor
            prescription = cognition_agent.generate_treatment_sequence(result["analysis_result"])
            
            # Reçeteyi sequences tablosuna kaydet
            body_str = json.dumps(prescription["body"])
            cursor.execute("""
                INSERT INTO sequences (device_id, name, color, body)
                VALUES (?, ?, ?, ?)
            """, (device_id, prescription["name"], prescription["color"], body_str))
            treatment_seq_id = cursor.lastrowid
        
        # Veritabanını güncelle
        cursor.execute(
            "UPDATE images SET analysis_result = ?, confidence_score = ?, treatment_sequence_id = ? WHERE id = ?",
            (result["analysis_result"], result["confidence_score"], treatment_seq_id, image_id)
        )
        conn.commit()
        
        # Güncel halini çek
        cursor.execute("SELECT * FROM images WHERE id = ? AND device_id = ?", (image_id, device_id))
        updated_row = cursor.fetchone()
        conn.close()
        
        return {
            "id": updated_row["id"],
            "name": updated_row["name"],
            "url": updated_row["url"],
            "analysis_result": updated_row["analysis_result"],
            "confidence_score": updated_row["confidence_score"],
            "treatment_sequence_id": updated_row["treatment_sequence_id"] if "treatment_sequence_id" in updated_row.keys() else None
        }
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- TOOLS -----------------
@router.get("/api/tools")
def get_tools(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM tools WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        tools_list = []
        for r in rows:
            tools_list.append({
                "id": r["id"],
                "name": r["name"],
                "x": r["x"],
                "y": r["y"],
                "z": r["z"]
            })
        return tools_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/tools/{tool_id}")
def delete_tool(tool_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM tools WHERE id = ? AND device_id = ?", (tool_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Tool {tool_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- SENSORS -----------------
@router.get("/api/sensors")
def get_sensors(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sensors WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        sensors_list = []
        for r in rows:
            sensors_list.append({
                "id": r["id"],
                "name": r["name"],
                "x": r["x"],
                "y": r["y"],
                "z": r["z"]
            })
        return sensors_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/sensors/{sensor_id}")
def delete_sensor(sensor_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM sensors WHERE id = ? AND device_id = ?", (sensor_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Sensor {sensor_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- IMAGES -----------------
@router.get("/api/images")
def get_images(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM images WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        images_list = []
        for r in rows:
            images_list.append({
                "id": r["id"],
                "name": r["name"],
                "url": r["url"],
                "analysis_result": r["analysis_result"] if "analysis_result" in r.keys() else None,
                "confidence_score": r["confidence_score"] if "confidence_score" in r.keys() else None,
                "treatment_sequence_id": r["treatment_sequence_id"] if "treatment_sequence_id" in r.keys() else None
            })
        return images_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/images/{image_id}")
def delete_image(image_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM images WHERE id = ? AND device_id = ?", (image_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Image {image_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

# ----------------- LOGS -----------------
@router.get("/api/logs")
def get_logs(device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM logs WHERE device_id = ?", (device_id,))
        rows = cursor.fetchall()
        conn.close()
        
        logs_list = []
        for r in rows:
            logs_list.append({
                "id": r["id"],
                "name": r["name"],
                "created_at": r["created_at"]
            })
        return logs_list
    except Exception as e:
        raise HTTPException(500, str(e))

@router.delete("/api/logs/{log_id}")
def delete_log(log_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM logs WHERE id = ? AND device_id = ?", (log_id, device_id))
        conn.commit()
        conn.close()
        return {"status": "success", "message": f"Log {log_id} deleted"}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/images/{image_id}/analyze")
def analyze_image(image_id: int, device_id: int = Depends(get_current_device_id)):
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM images WHERE id = ? AND device_id = ?", (image_id, device_id))
        row = cursor.fetchone()
        if not row:
            conn.close()
            raise HTTPException(404, "Image not found")
        
        # Yapay Zeka servisini çağır (Vision)
        result = vision_detector.analyze_image(image_id, row["url"])
        
        # Eğer bir hastalık tespit edildiyse LLM (Cognition) servisine yolla
        treatment_seq_id = row["treatment_sequence_id"] if "treatment_sequence_id" in row.keys() else None
        
        if result["analysis_result"]:
            # LLM reçete üretiyor
            prescription = cognition_agent.generate_treatment_sequence(result["analysis_result"])
            
            # Reçeteyi sequences tablosuna kaydet
            body_str = json.dumps(prescription["body"])
            cursor.execute("""
                INSERT INTO sequences (device_id, name, color, body)
                VALUES (?, ?, ?, ?)
            """, (device_id, prescription["name"], prescription["color"], body_str))
            treatment_seq_id = cursor.lastrowid
        
        # Veritabanını güncelle
        cursor.execute(
            "UPDATE images SET analysis_result = ?, confidence_score = ?, treatment_sequence_id = ? WHERE id = ?",
            (result["analysis_result"], result["confidence_score"], treatment_seq_id, image_id)
        )
        conn.commit()
        
        # Güncel halini çek
        cursor.execute("SELECT * FROM images WHERE id = ? AND device_id = ?", (image_id, device_id))
        updated_row = cursor.fetchone()
        conn.close()
        
        return {
            "id": updated_row["id"],
            "name": updated_row["name"],
            "url": updated_row["url"],
            "analysis_result": updated_row["analysis_result"],
            "confidence_score": updated_row["confidence_score"],
            "treatment_sequence_id": updated_row["treatment_sequence_id"] if "treatment_sequence_id" in updated_row.keys() else None
        }
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/patrol/start")
def start_autonomous_patrol(device_id: int = Depends(get_current_device_id)):
    import subprocess
    import sys
    try:
        subprocess.Popen([sys.executable, "edge_worker.py"])
        return {"status": "success", "message": "Otonom tarama donanım döngüsünde başlatıldı! Robot harekete geçti."}
    except Exception as e:
        raise HTTPException(500, str(e))
