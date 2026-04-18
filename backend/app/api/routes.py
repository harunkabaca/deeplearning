from fastapi import APIRouter, HTTPException
import requests
import jwt

from app.models.schemas import LoginCredentials, MoveRequest
from app.services.farmbot_service import farmbot_manager

from app.core.config import settings

router = APIRouter()


@router.post("/login")
def login(creds: LoginCredentials):
    try:
        login_data = creds.dict()

        r = requests.post(
            settings.FARMBOT_TOKEN_URL,
            json={"user": login_data}
        )

        data = r.json()

        if "token" in data:
            encoded_token = data["token"]["encoded"]
            unencoded = data["token"]["unencoded"]
            
            device_id = unencoded.get("bot")
            mqtt_ws = unencoded.get("mqtt_ws")
            mqtt_host = unencoded.get("mqtt")

            print("🔍 Device ID:", device_id)
            print("🚀 MQTT Server:", mqtt_host, "| WS:", mqtt_ws)

            farmbot_manager.setup_mqtt(
                encoded_token,
                device_id,
                mqtt_ws,
                mqtt_host
            )

            return data

        raise HTTPException(401, "login failed")

    except Exception as e:
        print("LOGIN ERROR:", e)
        raise HTTPException(500, str(e))


@router.post("/move/absolute")
def move_abs(req: MoveRequest):
    try:
        farmbot_manager.move_absolute(
            req.x,
            req.y,
            req.z,
            req.speed
        )

        return {"status": "ok"}

    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("/bot/position")
def get_position():
    return farmbot_manager.bot_state


@router.post("/control/stop")
def stop_robot():
    farmbot_manager.emergency_stop()
    return {"status": "emergency_stop_triggered"}

@router.post("/control/unlock")
def unlock_robot():
    farmbot_manager.emergency_unlock()
    return {"status": "unlocked"}

@router.post("/control/pin")
def control_pin(pin: int, value: int):
    farmbot_manager.toggle_pin(pin, value)
    return {"status": "success", "pin": pin, "value": value}

@router.post("/move/relative")
def move_rel(x: float = 0, y: float = 0, z: float = 0):
    farmbot_manager.move_relative(x, y, z)
    return {"status": "moving_relative"}