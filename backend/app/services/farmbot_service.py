import paho.mqtt.client as mqtt
import json
import ssl


class FarmBotService:
    def __init__(self):
        self.client = None
        self.device_id = None
        self.bot_state = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

    def setup_mqtt(self, token: str, raw_id: str, mqtt_ws: str = None, mqtt_host: str = None):
        import urllib.parse
        self.device_id = str(raw_id) if str(raw_id).startswith("device_") else f"device_{raw_id}"
        client_id = f"fb_{self.device_id}"

        host = "mqtt.farm.bot"
        port = 443
        path = "/ws"

        if mqtt_ws:
            parsed = urllib.parse.urlparse(mqtt_ws)
            host = parsed.hostname or host
            port = parsed.port or port
            path = parsed.path or path
        elif mqtt_host:
            host = mqtt_host

        try:
            # Paho MQTT V2 API sürümü uyarlaması
            try:
                from paho.mqtt.enums import CallbackAPIVersion
                self.client = mqtt.Client(callback_api_version=CallbackAPIVersion.VERSION2, client_id=client_id, transport="websockets")
            except ImportError:
                self.client = mqtt.Client(client_id=client_id, transport="websockets")

            # CRITICAL — FarmBot websocket ayarları doğru path ve header ile yapılıyor
            self.client.ws_set_options(path=path, headers={
                "Sec-WebSocket-Protocol": "mqtt",
            })

            self.client.tls_set()
            self.client.tls_insecure_set(True)

            # FarmBot MQTT Broker username olarak cihaz kimliğini ister, token ise parolanızdır.
            self.client.username_pw_set(self.device_id, token)

            self.client.on_connect = self._on_connect
            self.client.on_disconnect = self._on_disconnect
            self.client.on_message = self._on_message

            print(f"🔗 {host}:{port}{path} üzerinden bağlanıyor...")

            self.client.connect(host, port, 60)
            self.client.loop_start()

        except Exception as e:
            print("❌ BAĞLANTI ÖNCESİ HATA:", e)

    def _on_connect(self, client, userdata, flags, rc):
        if rc == 0:
            print("🚀 BAĞLANDI:", self.device_id)
            self.bot_state["status"] = "Bağlı"

            topic = f"bot/{self.device_id}/from_device"
            client.subscribe(topic)

        else:
            print("MQTT hata:", rc)

    def _on_disconnect(self, client, userdata, rc):
        print("📴 bağlantı koptu")

    def _on_message(self, client, userdata, msg):
        try:
            payload = json.loads(msg.payload.decode())

            if "location_data" in str(payload):
                pos = payload.get("args", {}) \
                    .get("location_data", {}) \
                    .get("position", {})

                if pos:
                    self.bot_state.update(pos)

        except:
            pass

    def move_absolute(self, x, y, z, speed=100):
        if not self.client or not self.client.is_connected():
            print("❌ Robot bağlı değil")
            return

        topic = f"bot/{self.device_id}/from_clients"

        payload = {
            "kind": "rpc_request",
            "args": {"label": "MOVE_ABSOLUTE"},
            "body": [{
                "kind": "move_absolute",
                "args": {
                    "location": {
                        "kind": "coordinate",
                        "args": {"x": x, "y": y, "z": z}
                    },
                    "speed": speed
                }
            }]
        }

        self.client.publish(topic, json.dumps(payload))
        print("📤 MOVE", x, y, z)


farmbot_manager = FarmBotService()