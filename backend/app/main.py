# app/main.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import router

app = FastAPI(title="AgroEdu Bridge Modular")

# Kökenleri (Origins) açıkça tanımlayalım
origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000", # İhtiyaten kalsın
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins, # Yıldız yerine listeyi verdik
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)