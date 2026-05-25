import time
import os
import json
from dotenv import load_dotenv
import google.generativeai as genai

# Load .env file
load_dotenv()

class CognitionAgent:
    def __init__(self):
        print("🧠 [P2AECF] Edge AI Cognition (Bilişsel) Modülü Başlatılıyor...")
        self.api_key = os.getenv("GEMINI_API_KEY")
        
        if self.api_key:
            genai.configure(api_key=self.api_key)
            # Use gemini-2.5-flash as it is fast and reliable for text/JSON generation
            self.model = genai.GenerativeModel('gemini-2.5-flash', generation_config={"response_mime_type": "application/json"})
            self.dummy_mode = False
            print("✅ [P2AECF] Cognition Modülü hazır (GERÇEK LLM / GEMINI BAĞLANTISI AKTİF).")
        else:
            self.dummy_mode = True
            time.sleep(1)
            print("⚠️ [P2AECF] GEMINI_API_KEY bulunamadı. Cognition Modülü Dummy Mode'da çalışacak.")

    def generate_treatment_sequence(self, diagnosis: str) -> dict:
        """
        Teşhis (diagnosis) bilgisini alıp, LLM prompt'u (veya simülasyon) aracılığıyla
        FarmBot'un uygulayabileceği bir Sequence (komut dizisi) döndürür.
        """
        print(f"🤖 [P2AECF Cognition] '{diagnosis}' için tedavi reçetesi üretiliyor...")
        
        if "Healthy" in diagnosis or diagnosis == "No_Detection":
            time.sleep(1)
            return {
                "name": "Bitki Sağlıklı (AI Onayı)",
                "color": "green",
                "body": [
                    {
                        "kind": "send_message",
                        "args": {"message": f"{diagnosis} tespit edildi. Müdahaleye gerek yok.", "message_type": "success"},
                        "body": [{"kind": "channel", "args": {"channel_name": "toast"}}]
                    }
                ]
            }
            
        if not self.dummy_mode:
            prompt = f"""
Sen bir Ziraat ve Hassas Tarım uzmanı FarmBot yapay zekasısın.
Tarlada "{diagnosis}" hastalığı (veya yabani otu) tespit edildi.
Lütfen bu bitki için FarmBot'un uygulayabileceği bir eylem planı (Sequence) reçetesi oluştur.
Yanıtın KESİNLİKLE AŞAĞIDAKİ JSON ŞEMASINA uymalıdır. Başka hiçbir açıklama yazma.

JSON Şeması:
{{
    "name": "Tedavi: {diagnosis} (AI)",
    "color": "red",
    "body": [
        {{
            "kind": "send_message",
            "args": {{"message": "Tedavi Başlıyor...", "message_type": "warn"}},
            "body": [{{"kind": "channel", "args": {{"channel_name": "toast"}}}}]
        }},
        {{
            "kind": "move_absolute",
            "args": {{
                "location": {{"kind": "coordinate", "args": {{"x": 100, "y": 250, "z": 0}}}},
                "offset": {{"kind": "coordinate", "args": {{"x": 0, "y": 0, "z": 0}}}},
                "speed": 100
            }},
            "body": []
        }},
        {{
            "kind": "write_pin",
            "args": {{"pin_number": 9, "pin_value": 1, "pin_mode": 0}},
            "body": []
        }},
        {{
            "kind": "wait",
            "args": {{"milliseconds": 3000}},
            "body": []
        }},
        {{
            "kind": "write_pin",
            "args": {{"pin_number": 9, "pin_value": 0, "pin_mode": 0}},
            "body": []
        }}
    ]
}}

KURALLAR:
1. Hastalığın/otun ciddiyetine veya türüne göre 'wait' komutundaki milliseconds değerini (örn: 2000, 5000, 8000) değiştirerek ilacın dozajını ayarla!
2. Başka hiçbir metin veya markdown ekleme, sadece saf JSON döndür.
"""
            try:
                response = self.model.generate_content(prompt)
                sequence = json.loads(response.text)
                print(f"✨ [P2AECF Cognition] Gemini API üzerinden dinamik reçete başarıyla üretildi!")
                return sequence
            except Exception as e:
                print(f"❌ [P2AECF Cognition] LLM Hatası: {str(e)}. Dummy reçeteye dönülüyor...")

        # Hasta bitkiler için dummy LLM reçetesi (Fallback)
        time.sleep(2)
        return {
            "name": f"Tedavi: {diagnosis} (AI Fallback)",
            "color": "red",
            "body": [
                {
                    "kind": "send_message",
                    "args": {"message": f"AI Tedavi Reçetesi Başlıyor: {diagnosis} saptandı.", "message_type": "warn"},
                    "body": [{"kind": "channel", "args": {"channel_name": "toast"}}]
                },
                {
                    "kind": "move_absolute",
                    "args": {
                        "location": {"kind": "coordinate", "args": {"x": 100, "y": 250, "z": 0}},
                        "offset": {"kind": "coordinate", "args": {"x": 0, "y": 0, "z": 0}},
                        "speed": 100
                    },
                    "body": []
                },
                {
                    "kind": "write_pin",
                    "args": {"pin_number": 9, "pin_value": 1, "pin_mode": 0},
                    "body": []
                },
                {
                    "kind": "wait",
                    "args": {"milliseconds": 5000},
                    "body": []
                },
                {
                    "kind": "write_pin",
                    "args": {"pin_number": 9, "pin_value": 0, "pin_mode": 0},
                    "body": []
                },
                {
                    "kind": "send_message",
                    "args": {"message": "AI ilaçlama/tedavi işlemi tamamlandı.", "message_type": "success"},
                    "body": [{"kind": "channel", "args": {"channel_name": "toast"}}]
                }
            ]
        }

cognition_agent = CognitionAgent()
