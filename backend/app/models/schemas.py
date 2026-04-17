from pydantic import BaseModel

class LoginCredentials(BaseModel):
    email: str
    password: str

class MoveRequest(BaseModel):
    x: float = 0
    y: float = 0
    z: float = 0
    speed: int = 100