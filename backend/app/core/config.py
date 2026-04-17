class Settings:
    PROJECT_NAME: str = "FarmBot Bridge API"
    MQTT_BROKER: str = "mqtt.farm.bot"
    MQTT_PORT: int = 443
    FARMBOT_TOKEN_URL: str = "https://my.farmbot.io/api/tokens"

settings = Settings()