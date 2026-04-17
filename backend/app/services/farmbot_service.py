import paho.mqtt.client as mqtt
import json
import ssl


class FarmBotService:
    def __init__(self):
        self.client = None
        self.device_id = None
        self.bot_state = {"x": 0, "y": 0, "z": 0, "status": "Çevrimdışı"}

    def setup_mqtt(self, token: str, raw_id: str):
        self.device_id = str(raw_id) if str(raw_id).startswith("device_") else f"device_{raw_id}"
        client_id = f"fb_{self.device_id}"

        try:
            self.client = mqtt.Client(client_id=client_id, transport="websockets")

            # CRITICAL — FarmBot websocket upgrade
            self.client.ws_set_options(path="/mqtt")

            # subprotocol patch
            self.client._ws_options["headers"] = {
                "Sec-WebSocket-Protocol": "mqtt",
                "Origin": "https://my.farm.bot"
            }

            self.client.tls_set()
            self.client.tls_insecure_set(True)

            # FarmBot auth (bu doğru format)
            self.client.username_pw_set("bot", token)

            self.client.on_connect = self._on_connect
            self.client.on_disconnect = self._on_disconnect
            self.client.on_message = self._on_message

            print("🔗 mqtt.farm.bot:443 bağlanıyor...")

            self.client.connect("mqtt.farm.bot", 443, 60)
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