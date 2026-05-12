import paho.mqtt.client as mqtt
import json
import ssl
import urllib.parse
import uuid

class AgroEduService:
    def __init__(self):
        self.client = None
        self.device_id = None
        self.bot_state = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

    def setup_mqtt(self, token: str, raw_id: str, mqtt_ws: str = None, mqtt_host: str = None):
        if self.client:
            print("🧹 Eski MQTT bağlantısı temizleniyor...")
            self.client.loop_stop()
            self.client.disconnect()
            
        self.device_id = str(raw_id) if str(raw_id).startswith("device_") else f"device_{raw_id}"
        client_id = f"fb_{self.device_id}"

        parsed = urllib.parse.urlparse(mqtt_ws)
        host = parsed.hostname
        port = parsed.port or 443
        path = parsed.path or "/ws/mqtt"

        try:
            from paho.mqtt.enums import CallbackAPIVersion
            self.client = mqtt.Client(
                callback_api_version=CallbackAPIVersion.VERSION2,
                client_id=client_id,
                transport="websockets"
            )
        except ImportError:
            self.client = mqtt.Client(client_id=client_id, transport="websockets")

        self.client.ws_set_options(path=path, headers={"Sec-WebSocket-Protocol": "mqtt"})

        ssl_ctx = ssl.create_default_context()
        ssl_ctx.check_hostname = False
        ssl_ctx.verify_mode = ssl.CERT_NONE
        self.client.tls_set_context(ssl_ctx)

        self.client.username_pw_set(self.device_id, token)

        self.client.on_connect = self._on_connect
        self.client.on_disconnect = self._on_disconnect
        self.client.on_message = self._on_message

        print(f"🔗 {host}:{port}{path} üzerinden bağlanıyor...")
        self.client.connect(host, port, 60)
        self.client.loop_start()

    def _on_connect(self, client, userdata, flags, reason_code, properties=None):
        if reason_code == 0:
            print("🚀 BAĞLANDI:", self.device_id)
            self.bot_state["status"] = "Bağlı"
            client.subscribe(f"bot/{self.device_id}/from_device")
            client.subscribe(f"bot/{self.device_id}/status") # AgroEdu durum güncellemeleri
        else:
            print("MQTT hata:", reason_code)

    def _on_disconnect(self, client, userdata, disconnect_flags=None, reason_code=None, properties=None):
        print("📴 bağlantı koptu")

    def _on_message(self, client, userdata, msg):
        try:
            payload = json.loads(msg.payload.decode())
            topic = msg.topic
            
            if topic.endswith("/status"):
                # Direkt state tree
                if "location_data" in payload:
                    pos = payload["location_data"].get("position", {})
                    if pos:
                        self.bot_state.update(pos)
                if "informational_settings" in payload:
                    if "locked" in payload["informational_settings"]:
                        self.bot_state["locked"] = payload["informational_settings"]["locked"]
            
            elif topic.endswith("/from_device"):
                # Gelen her yanıtı loglayalım ki hatayı görelim
                if "kind" in payload and payload["kind"] in ["rpc_ok", "rpc_error"]:
                    print(f"🤖 ROBOT CEVABI: {payload['kind']} -> {payload.get('args', {})}")
                
                # Mevcut location loglaması
                if "location_data" in str(payload):
                    pos = payload.get("args", {}).get("location_data", {}).get("position", {})
                    if pos:
                        self.bot_state.update(pos)
        except Exception as e:
            print(f"Mesaj işleme hatası: {e}")

    def move_absolute(self, x, y, z, speed=100):
        if not self.client or not self.client.is_connected():
            print("❌ Robot bağlı değil")
            return

        # AgroEdu her RPC isteği için benzersiz bir ID bekler
        rpc_uuid = str(uuid.uuid4())

        topic = f"bot/{self.device_id}/from_clients"
        
        payload = {
            "kind": "rpc_request",
            "args": {
                "label": f"MOVE_TO_{x}_{y}"
            },
            "body": [{
                "kind": "move_absolute",
                "args": {
                    "location": {
                        "kind": "coordinate",
                        "args": {"x": x, "y": y, "z": z}
                    },
                    "offset": { # Offset eklemek çoğu sürümde şarttır
                        "kind": "coordinate", 
                        "args": {"x": 0, "y": 0, "z": 0}
                    },
                    "speed": speed
                }
            }]
        }
        
        # UUID'yi en dış katmana ekliyoruz
        payload["args"]["uuid"] = rpc_uuid

        self.client.publish(topic, json.dumps(payload))
        print(f"📤 [UUID: {rpc_uuid[:8]}] MOVE {x}, {y}, {z}")

    def emergency_stop(self):
        """Robotu anında kilitler."""
        payload = {
            "kind": "rpc_request",
            "args": {"label": "E-STOP", "priority": 100, "uuid": str(uuid.uuid4())},
            "body": [{"kind": "emergency_lock", "args": {}}]
        }
        self.client.publish(f"bot/{self.device_id}/from_clients", json.dumps(payload))
        print("🚨 ACİL DURUM: Robot kilitlendi!")
    
    def emergency_unlock(self):
        """E-Stop kilidini açar (Robotun tekrar hareket etmesi için şart)."""
        payload = {
            "kind": "rpc_request",
            "args": {"label": "UNLOCK", "uuid": str(uuid.uuid4())},
            "body": [{"kind": "emergency_unlock", "args": {}}]
        }
        self.client.publish(f"bot/{self.device_id}/from_clients", json.dumps(payload))
        print("🔓 Kilit açıldı, robot hazır.")
    
    def toggle_pin(self, pin_number: int, status: int):
        """
        Işık (8), Su (9) veya Vakum (10) gibi pinleri kontrol eder.
        status: 1 (Açık), 0 (Kapalı)
        """
        payload = {
            "kind": "rpc_request",
            "args": {"label": "WRITE_PIN", "uuid": str(uuid.uuid4())},
            "body": [{
                "kind": "write_pin",
                "args": {
                    "pin_number": pin_number,
                    "pin_value": status,
                    "pin_mode": 0 # 0: Digital, 1: Analog
                }
            }]
        }
        self.client.publish(f"bot/{self.device_id}/from_clients", json.dumps(payload))
        print(f"🔌 Pin {pin_number} durumu: {status}")
    
    def move_relative(self, x=0, y=0, z=0, speed=100):
        """Mevcut konumun üzerine ekleyerek hareket eder (Jogging)."""
        payload = {
            "kind": "rpc_request",
            "args": {"label": "RELATIVE_MOVE", "uuid": str(uuid.uuid4())},
            "body": [{
                "kind": "move_relative",
                "args": {
                    "x": x, "y": y, "z": z, 
                    "speed": speed
                }
            }]
        }
        self.client.publish(f"bot/{self.device_id}/from_clients", json.dumps(payload))
        print(f"🏃 Jogging: {x}, {y}, {z}")

    def home(self, axis="all", speed=100):
        """Robotu bilinen sıfır noktasına (0,0,0) gönderir."""
        payload = {
            "kind": "rpc_request",
            "args": {"label": "GO_HOME", "uuid": str(uuid.uuid4())},
            "body": [{
                "kind": "home",
                "args": {"axis": axis, "speed": speed}
            }]
        }
        self.client.publish(f"bot/{self.device_id}/from_clients", json.dumps(payload))
        print(f"🏠 Eve gidiliyor: {axis}")

    def find_home(self, axis="all", speed=100):
        """Robotu fiziksel olarak kalibre eder (Homing)."""
        payload = {
            "kind": "rpc_request",
            "args": {"label": "FIND_HOME", "uuid": str(uuid.uuid4())},
            "body": [{
                "kind": "find_home",
                "args": {"axis": axis, "speed": speed}
            }]
        }
        self.client.publish(f"bot/{self.device_id}/from_clients", json.dumps(payload))
        print(f"🔍 Sıfır noktası aranıyor (Kalibrasyon): {axis}")

    def execute_sequence(self, sequence_id: int):
        """Kayıtlı bir sekansı MQTT RPC üzerinden çalıştırır."""
        if not self.client or not self.client.is_connected():
            raise Exception("Robot bağlı değil")
        rpc_uuid = str(uuid.uuid4())
        payload = {
            "kind": "rpc_request",
            "args": {"label": f"EXECUTE_SEQ_{sequence_id}", "uuid": rpc_uuid},
            "body": [{
                "kind": "execute",
                "args": {"sequence_id": sequence_id}
            }]
        }
        self.client.publish(f"bot/{self.device_id}/from_clients", json.dumps(payload))
        print(f"▶️ Sekans çalıştırıldı: ID={sequence_id} UUID={rpc_uuid[:8]}")

agroedu_manager = AgroEduService()
