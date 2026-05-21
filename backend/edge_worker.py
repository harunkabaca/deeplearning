import time
import cv2
import numpy as np
import sqlite3
import json
import os
import requests
import random
from app.services.ai_vision import vision_detector
from app.services.ai_cognition import cognition_agent

USE_REAL_MODEL = False
MODEL_PATH = "ml_models/best.pt"

# Gerçek modeli sadece kullanacaksak yükleyelim
yolo_model = None
if USE_REAL_MODEL:
    try:
        from ultralytics import YOLO
        yolo_model = YOLO(MODEL_PATH)
        print(f"✅ Gerçek YOLO modeli yüklendi: {MODEL_PATH}")
    except Exception as e:
        print(f"⚠️ Gerçek model yüklenemedi: {e}")
        print("💡 Lütfen ultralytics kütüphanesini kurun ve best.pt dosyasını ml_models klasörüne ekleyin.")
        USE_REAL_MODEL = False

def get_green_percentage(image_path):
    """OpenCV ile yeşil piksel yoğunluğunu hesaplar."""
    img = cv2.imread(image_path)
    if img is None:
        return 0
    # BGR to HSV
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    # Yeşil renk aralığı
    lower_green = np.array([35, 40, 40])
    upper_green = np.array([85, 255, 255])
    # Maskeleme
    mask = cv2.inRange(hsv, lower_green, upper_green)
    # Yeşil piksel oranı
    green_pixels = cv2.countNonZero(mask)
    total_pixels = img.shape[0] * img.shape[1]
    return (green_pixels / total_pixels) * 100

def analyze_with_yolo(img_path):
    """Gerçek YOLO modeli ile analiz yapar."""
    if not yolo_model:
        return {"analysis_result": "Unknown", "confidence_score": 0.0}
    
    # YOLO sınıflandırma veya tespit modelini çalıştır
    results = yolo_model(img_path)
    
    # Sınıflandırma (Classification) modeli kullanılıyorsa:
    if hasattr(results[0], 'probs') and getattr(results[0], 'probs', None) is not None:
        probs = results[0].probs
        top1_index = probs.top1
        top1_conf = probs.top1conf.item() * 100
        class_name = results[0].names[top1_index]
        return {"analysis_result": class_name, "confidence_score": round(top1_conf, 1)}
    
    # Tespit (Detection) modeli kullanılıyorsa:
    if hasattr(results[0], 'boxes') and getattr(results[0], 'boxes', None) is not None and len(results[0].boxes) > 0:
        # En yüksek güvenli kutuyu al
        box = results[0].boxes[0]
        conf = box.conf.item() * 100
        class_name = results[0].names[int(box.cls.item())]
        return {"analysis_result": class_name, "confidence_score": round(conf, 1)}
        
    return {"analysis_result": "No_Detection", "confidence_score": 0.0}

def run_edge_loop():
    print("🚜 [EDGE WORKER] Gerçek Donanım Döngüsü Başladı!")
    print(f"🤖 Yapay Zeka Modu: {'GERÇEK MODEL (YOLO)' if USE_REAL_MODEL else 'SİMÜLASYON (LLM)'}")
    print("-------------------------------------------------")
    
    # Veritabanından gerçek bitki noktalarını al (Simülasyon için)
    db_path = 'app/../agrobot.db'
    conn = sqlite3.connect(db_path)
    c = conn.cursor()
    c.execute("SELECT * FROM points WHERE device_id = 1")
    plants = c.fetchall()
    
    # 5 adet tarama noktası belirle (3 boş toprak, 2 bitki noktası)
    scan_points = [
        {"x": 0, "y": 0, "z": 0, "is_plant": False},
        {"x": 100, "y": 0, "z": 0, "is_plant": False},
    ]
    
    for p in plants:
        scan_points.append({"x": p[4], "y": p[5], "z": p[6], "is_plant": True})
        
    scan_points.append({"x": 500, "y": 500, "z": 0, "is_plant": False})

    device_id = 1

    for idx, pt in enumerate(scan_points):
        print(f"\n📍 Robot Hareketi: X:{pt['x']}, Y:{pt['y']}, Z:{pt['z']} noktasına gidiliyor...")
        
        # Dijital İkiz (Digital Twin) ve Robot durumunu güncellemek için API'ye HTTP POST gönder
        try:
            requests.post("http://localhost:8000/move/absolute", json={
                "x": float(pt['x'] if isinstance(pt['x'], (int, float)) else 0.0),
                "y": float(pt['y'] if isinstance(pt['y'], (int, float)) else 0.0),
                "z": float(pt['z'] if isinstance(pt['z'], (int, float)) else 0.0),
                "speed": 100.0
            }, timeout=2)
        except Exception as e:
            print(f"⚠️ Robot API bağlantı hatası: {e}")
            
        time.sleep(2) # Dijital ikizin güncellenmesi için bekleme süresi
        
        # Kamera Çekimi (Simülasyon: Klasörden okuma)
        print("📸 Kamera: Fotoğraf çekiliyor...")
        img_path = 'dummy_camera/plant.jpg' if pt['is_plant'] else 'dummy_camera/soil.jpg'
        
        # 1. Görüntü İşleme (Computer Vision)
        green_pct = get_green_percentage(img_path)
        print(f"📊 OpenCV Analizi: %{green_pct:.1f} yeşil piksel tespit edildi.")
        
        if green_pct > 5.0:
            print("🌿 BİTKİ TESPİT EDİLDİ! AI modelleri devreye giriyor...")
            
            dummy_url = f"https://picsum.photos/seed/edge_{random.randint(1,1000)}/600/400"
            
            if USE_REAL_MODEL:
                vision_result = analyze_with_yolo(img_path)
                print(f"🧠 [Edge Vision (YOLO)] Teşhis: {vision_result['analysis_result']} (Güven: {vision_result['confidence_score']}%)")
            else:
                vision_result = vision_detector.analyze_image(999, dummy_url)
                print(f"🧠 [Edge Vision (LLM)] Teşhis: {vision_result['analysis_result']} (Güven: {vision_result['confidence_score']}%)")
            
            treatment_seq_id = None
            
            is_healthy = "Healthy" in vision_result["analysis_result"] or vision_result["analysis_result"] == "No_Detection"
            
            if not is_healthy:
                print("⚠️ Hastalık bulundu! Cognition Agent (LLM) reçete hazırlıyor...")
                # Edge AI Cognition Modelini Çalıştır
                prescription = cognition_agent.generate_treatment_sequence(vision_result["analysis_result"])
                
                # Reçeteyi Buluta (DB) Gönder
                c.execute(
                    "INSERT INTO sequences (device_id, name, color, body) VALUES (?, ?, ?, ?)",
                    (device_id, prescription["name"], prescription["color"], json.dumps(prescription["body"]))
                )
                treatment_seq_id = c.lastrowid
                print(f"✅ [Edge Cognition] Reçete oluşturuldu ve buluta gönderildi (ID: {treatment_seq_id})")
            
            # Fotoğrafı ve Analiz Sonucunu Buluta (DB) Gönder
            img_name = f"Edge_Scan_{vision_result['analysis_result']}_{idx}"
            c.execute(
                "INSERT INTO images (device_id, name, url, analysis_result, confidence_score, treatment_sequence_id) VALUES (?, ?, ?, ?, ?, ?)",
                (device_id, img_name, dummy_url, vision_result["analysis_result"], vision_result["confidence_score"], treatment_seq_id)
            )
            print("☁️ Veriler bulut sunucusuna senkronize edildi.")
            
        else:
            print("🟤 Sadece toprak. Pas geçiliyor.")
            
        time.sleep(1)

    conn.commit()
    conn.close()
    print("\n🏁 [EDGE WORKER] Tarama görevi başarıyla tamamlandı!")

if __name__ == "__main__":
    run_edge_loop()
