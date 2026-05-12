class Settings:
    PROJECT_NAME: str = "AgroEdu Bridge API"
    MQTT_BROKER: str = "mqtt.farm.bot"
    MQTT_PORT: int = 443
    CLOUD_URL: str = "https://my.farmbot.io"
    FARMBOT_TOKEN_URL: str = f"{CLOUD_URL}/api/tokens"

settings = Settings()