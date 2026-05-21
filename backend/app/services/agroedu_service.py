import paho.mqtt.client as mqtt
import json
import ssl
import urllib.parse
import uuid

class AgroEduService:
    def __init__(self):
        self.clients = {}  # {device_id: mqtt.Client}
        self.device_id_map = {}  # {device_serial: device_id}
        self.states = {}  # {device_id: {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}}

    def get_position(self, device_id: int):
        """Cihazın son konum ve durum verisini döner."""
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}
        return self.states[d_id]

    def setup_mqtt(self, token: str, raw_id, mqtt_ws: str = None, mqtt_host: str = None):
        if isinstance(raw_id, str):
            if "agrobot_" in raw_id:
                try:
                    device_id = int(raw_id.split("agrobot_")[-1])
                except ValueError:
                    device_id = 1
            elif "device_" in raw_id:
                try:
                    device_id = int(raw_id.split("device_")[-1])
                except ValueError:
                    device_id = 1
            else:
                try:
                    device_id = int(raw_id)
                except ValueError:
                    device_id = 1
        else:
            device_id = int(raw_id)
        
        # Eğer bu cihaz için aktif bir MQTT bağlantısı varsa temizle
        if device_id in self.clients:
            print(f"🧹 Cihaz {device_id} için eski MQTT bağlantısı temizleniyor...")
            old_client = self.clients[device_id]
            try:
                old_client.loop_stop()
                old_client.disconnect()
            except Exception as e:
                print(f"Eski baglanti temizlenirken hata: {e}")
            del self.clients[device_id]

        # Cihazın seri numarasını bulmak veya oluşturmak
        device_serial = f"device_agrobot_{device_id}"
        self.device_id_map[device_serial] = device_id
        
        if device_id not in self.states:
            self.states[device_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client_id = f"fb_{device_serial}"

        parsed = urllib.parse.urlparse(mqtt_ws)
        host = parsed.hostname
        port = parsed.port or 443
        path = parsed.path or "/ws/mqtt"

        try:
            from paho.mqtt.enums import CallbackAPIVersion
            client = mqtt.Client(
                callback_api_version=CallbackAPIVersion.VERSION2,
                client_id=client_id,
                transport="websockets"
            )
        except ImportError:
            client = mqtt.Client(client_id=client_id, transport="websockets")

        client.ws_set_options(path=path, headers={"Sec-WebSocket-Protocol": "mqtt"})

        # WSS veya port 443 ise SSL/TLS kullan
        if parsed.scheme == "wss" or port == 443:
            ssl_ctx = ssl.create_default_context()
            ssl_ctx.check_hostname = False
            ssl_ctx.verify_mode = ssl.CERT_NONE
            client.tls_set_context(ssl_ctx)
            print(f"🔒 Cihaz {device_id} için Güvenli TLS bağlantısı yapılandırıldı.")
        else:
            print(f"🔓 Cihaz {device_id} için Şifresiz yerel bağlantı yapılandırıldı.")

        client.username_pw_set(device_serial, token)

        # Callback parametrelerinde kullanmak üzere kimlikleri sakla
        client.user_data_set({"device_id": device_id, "device_serial": device_serial})

        client.on_connect = self._on_connect
        client.on_disconnect = self._on_disconnect
        client.on_message = self._on_message

        print(f"🔗 Cihaz {device_id} ({device_serial}), {host}:{port}{path} üzerinden bağlanıyor...")
        client.connect(host, port, 60)
        client.loop_start()
        
        self.clients[device_id] = client

    def _on_connect(self, client, userdata, flags, reason_code, properties=None):
        device_id = userdata.get("device_id")
        device_serial = userdata.get("device_serial")
        
        if reason_code == 0:
            print(f"🚀 BAĞLANDI: Cihaz {device_id} ({device_serial})")
            if device_id not in self.states:
                self.states[device_id] = {"x": 0, "y": 0, "z": 0, "status": "Bağlı"}
            else:
                self.states[device_id]["status"] = "Bağlı"
            
            client.subscribe(f"bot/{device_serial}/from_device")
            client.subscribe(f"bot/{device_serial}/status")
        else:
            print(f"MQTT hata (Cihaz {device_id}): {reason_code}")

    def _on_disconnect(self, client, userdata, disconnect_flags=None, reason_code=None, properties=None):
        device_id = userdata.get("device_id") if userdata else "Bilinmeyen"
        print(f"📴 Cihaz {device_id} bağlantısı koptu.")

    def _on_message(self, client, userdata, msg):
        device_id = userdata.get("device_id") if userdata else None
        if not device_id:
            # Konudan cihaz ID'sini çözümlemeyi deneyelim
            parts = msg.topic.split("/")
            if len(parts) >= 2:
                device_serial = parts[1]
                device_id = self.device_id_map.get(device_serial)
                
        if not device_id:
            return

        if device_id not in self.states:
            self.states[device_id] = {"x": 0, "y": 0, "z": 0, "status": "Bağlı"}

        try:
            payload = json.loads(msg.payload.decode())
            topic = msg.topic
            
            if topic.endswith("/status"):
                if "location_data" in payload:
                    pos = payload["location_data"].get("position", {})
                    if pos:
                        self.states[device_id].update(pos)
                if "informational_settings" in payload:
                    if "locked" in payload["informational_settings"]:
                        self.states[device_id]["locked"] = payload["informational_settings"]["locked"]
            
            elif topic.endswith("/from_device"):
                if "kind" in payload and payload["kind"] in ["rpc_ok", "rpc_error"]:
                    print(f"🤖 ROBOT CEVABI (Cihaz {device_id}): {payload['kind']} -> {payload.get('args', {})}")
                
                if "location_data" in str(payload):
                    pos = payload.get("args", {}).get("location_data", {}).get("position", {})
                    if pos:
                        self.states[device_id].update(pos)
        except Exception as e:
            print(f"Mesaj işleme hatası (Cihaz {device_id}): {e}")

    def move_absolute(self, device_id: int, x, y, z, speed=100):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"ℹ️ [SİMÜLATÖR] Cihaz {d_id} bagli degil. Hareket sanal olarak simule ediliyor -> ({x}, {y}, {z})")
            self.states[d_id]["x"] = x
            self.states[d_id]["y"] = y
            self.states[d_id]["z"] = z
            return

        device_serial = f"device_agrobot_{d_id}"
        rpc_uuid = str(uuid.uuid4())
        topic = f"bot/{device_serial}/from_clients"
        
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
                    "offset": {
                        "kind": "coordinate", 
                        "args": {"x": 0, "y": 0, "z": 0}
                    },
                    "speed": speed
                }
            }]
        }
        
        payload["args"]["uuid"] = rpc_uuid
        client.publish(topic, json.dumps(payload))
        print(f"📤 Cihaz {d_id} [UUID: {rpc_uuid[:8]}] MOVE {x}, {y}, {z}")

    def emergency_stop(self, device_id: int):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"🚨 [SİMÜLATÖR] Cihaz {d_id} bagli degil. Acil durum durdurma simule edildi!")
            self.states[d_id]["status"] = "Kilitli"
            return

        device_serial = f"device_agrobot_{d_id}"
        payload = {
            "kind": "rpc_request",
            "args": {"label": "E-STOP", "priority": 100, "uuid": str(uuid.uuid4())},
            "body": [{"kind": "emergency_lock", "args": {}}]
        }
        client.publish(f"bot/{device_serial}/from_clients", json.dumps(payload))
        print(f"🚨 ACİL DURUM: Cihaz {d_id} kilitlendi!")
    
    def emergency_unlock(self, device_id: int):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"🔓 [SİMÜLATÖR] Cihaz {d_id} bagli degil. Kilidin acilmasi simule edildi!")
            self.states[d_id]["status"] = "Bağlı"
            return

        device_serial = f"device_agrobot_{d_id}"
        payload = {
            "kind": "rpc_request",
            "args": {"label": "UNLOCK", "uuid": str(uuid.uuid4())},
            "body": [{"kind": "emergency_unlock", "args": {}}]
        }
        client.publish(f"bot/{device_serial}/from_clients", json.dumps(payload))
        print(f"🔓 Kilidi açıldı, Cihaz {d_id} hazır.")
    
    def toggle_pin(self, device_id: int, pin_number: int, status: int):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        if "pins" not in self.states[d_id]:
            self.states[d_id]["pins"] = {}
        self.states[d_id]["pins"][str(pin_number)] = status

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"🔌 [SİMÜLATÖR] Cihaz {d_id} bagli degil. Pin {pin_number} durumu {status} olarak simule edildi.")
            return

        device_serial = f"device_agrobot_{d_id}"
        payload = {
            "kind": "rpc_request",
            "args": {"label": "WRITE_PIN", "uuid": str(uuid.uuid4())},
            "body": [{
                "kind": "write_pin",
                "args": {
                    "pin_number": pin_number,
                    "pin_value": status,
                    "pin_mode": 0
                }
            }]
        }
        client.publish(f"bot/{device_serial}/from_clients", json.dumps(payload))
        print(f"🔌 Cihaz {d_id} Pin {pin_number} durumu: {status}")
    
    def move_relative(self, device_id: int, x=0, y=0, z=0, speed=100):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"🏃 [SİMÜLATÖR] Cihaz {d_id} bagli degil. Göreceli hareket simule ediliyor -> ({x}, {y}, {z})")
            self.states[d_id]["x"] = self.states[d_id].get("x", 0) + x
            self.states[d_id]["y"] = self.states[d_id].get("y", 0) + y
            self.states[d_id]["z"] = self.states[d_id].get("z", 0) + z
            return

        device_serial = f"device_agrobot_{d_id}"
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
        client.publish(f"bot/{device_serial}/from_clients", json.dumps(payload))
        print(f"🏃 Cihaz {d_id} Jogging: {x}, {y}, {z}")

    def home(self, device_id: int, axis="all", speed=100):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"🏠 [SİMÜLATÖR] Cihaz {d_id} bagli degil. Sifirlama simule ediliyor -> {axis}")
            if axis == "all":
                self.states[d_id]["x"] = 0
                self.states[d_id]["y"] = 0
                self.states[d_id]["z"] = 0
            elif axis == "x":
                self.states[d_id]["x"] = 0
            elif axis == "y":
                self.states[d_id]["y"] = 0
            elif axis == "z":
                self.states[d_id]["z"] = 0
            return

        device_serial = f"device_agrobot_{d_id}"
        payload = {
            "kind": "rpc_request",
            "args": {"label": "GO_HOME", "uuid": str(uuid.uuid4())},
            "body": [{
                "kind": "home",
                "args": {"axis": axis, "speed": speed}
            }]
        }
        client.publish(f"bot/{device_serial}/from_clients", json.dumps(payload))
        print(f"🏠 Cihaz {d_id} Eve gidiliyor: {axis}")

    def find_home(self, device_id: int, axis="all", speed=100):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"🔍 [SİMÜLATÖR] Cihaz {d_id} bagli degil. Kalibrasyon simule ediliyor -> {axis}")
            if axis == "all":
                self.states[d_id]["x"] = 0
                self.states[d_id]["y"] = 0
                self.states[d_id]["z"] = 0
            elif axis == "x":
                self.states[d_id]["x"] = 0
            elif axis == "y":
                self.states[d_id]["y"] = 0
            elif axis == "z":
                self.states[d_id]["z"] = 0
            return

        device_serial = f"device_agrobot_{d_id}"
        payload = {
            "kind": "rpc_request",
            "args": {"label": "FIND_HOME", "uuid": str(uuid.uuid4())},
            "body": [{
                "kind": "find_home",
                "args": {"axis": axis, "speed": speed}
            }]
        }
        client.publish(f"bot/{device_serial}/from_clients", json.dumps(payload))
        print(f"🔍 Cihaz {d_id} Sıfır noktası aranıyor: {axis}")

    def execute_sequence(self, device_id: int, sequence_id: int):
        d_id = int(device_id)
        if d_id not in self.states:
            self.states[d_id] = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

        client = self.clients.get(d_id)
        if not client or not client.is_connected():
            print(f"▶️ [SİMÜLATÖR] Cihaz {d_id} bagli degil. Sekans sanal olarak calistirildi: ID={sequence_id}")
            return
            
        device_serial = f"device_agrobot_{d_id}"
        rpc_uuid = str(uuid.uuid4())
        payload = {
            "kind": "rpc_request",
            "args": {"label": f"EXECUTE_SEQ_{sequence_id}", "uuid": rpc_uuid},
            "body": [{
                "kind": "execute",
                "args": {"sequence_id": sequence_id}
            }]
        }
        client.publish(f"bot/{device_serial}/from_clients", json.dumps(payload))
        print(f"▶️ Cihaz {d_id} Sekans çalıştırıldı: ID={sequence_id} UUID={rpc_uuid[:8]}")

agroedu_manager = AgroEduService()
