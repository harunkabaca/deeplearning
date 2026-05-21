import os

class Settings:
    PROJECT_NAME: str = "AgroEdu Bridge API"
    MQTT_BROKER: str = os.getenv("MQTT_BROKER", "127.0.0.1")
    MQTT_PORT: int = int(os.getenv("MQTT_PORT", "1883"))
    CLOUD_URL: str = os.getenv("CLOUD_URL", "http://127.0.0.1:8000")
    FARMBOT_TOKEN_URL: str = f"{CLOUD_URL}/api/tokens"

settings = Settings()