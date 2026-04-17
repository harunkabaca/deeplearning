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

            decoded = jwt.decode(
                encoded_token,
                options={"verify_signature": False}
            )

            device_id = decoded.get("bot") or decoded.get("sub")

            print("🔍 Device ID:", device_id)

            farmbot_manager.setup_mqtt(
                encoded_token,
                device_id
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