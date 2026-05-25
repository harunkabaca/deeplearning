import time
import cv2
import numpy as np
import sqlite3
import json
import os
import requests
import random
import sys
from app.core.database import get_db_connection
from app.services.ai_vision import vision_detector
from app.services.ai_cognition import cognition_agent

USE_REAL_MODEL = True

# Dinamik yükleme için önbellek sözlüğü
loaded_models = {}

def get_model_for_plant(plant_name):
    """Verilen bitki ismine göre ilgili modeli dinamik olarak RAM'e yükler veya önbellekten getirir."""
    if not USE_REAL_MODEL:
        return None
        
    if not plant_name:
        plant_name = "default"
        
    safe_name = str(plant_name).lower().replace(" ", "_")
    model_path = f"ml_models/{safe_name}.pt"
    
    # Model zaten RAM'de yüklüyse tekrar yükleme
    if safe_name in loaded_models:
        return loaded_models[safe_name]
        
    try:
        from ultralytics import YOLO
        if os.path.exists(model_path):
            print(f"🧠 [AKILLI RAM] {plant_name} için özel model yükleniyor: {model_path}")
            model = YOLO(model_path)
            loaded_models.clear() # Sadece o anki modeli RAM'de tut (RAM Tasarrufu)
            loaded_models[safe_name] = model
            return model
        else:
            # İlgili bitki modeli yoksa genel (fallback) model olarak best.pt kullan
            fallback_path = "ml_models/best.pt"
            if os.path.exists(fallback_path):
                print(f"⚠️ {model_path} bulunamadı. Genel (Fallback) model yükleniyor: {fallback_path}")
                model = YOLO(fallback_path)
                loaded_models.clear()
                loaded_models[safe_name] = model
                return model
            else:
                print(f"❌ {fallback_path} de bulunamadı! Model klasörünü kontrol edin.")
                return None
    except Exception as e:
        print(f"⚠️ Model yüklenirken hata: {e}")
        return None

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

def analyze_with_yolo(img_path, plant_name=None):
    """Gerçek YOLO modeli ile analiz yapar ve çizimli (annotated) resmi kaydeder."""
    model = get_model_for_plant(plant_name)
    if not model:
        return {"analysis_result": "Unknown", "confidence_score": 0.0, "annotated_url": None}
    
    # YOLO sınıflandırma veya tespit modelini çalıştır
    results = model(img_path)
    
    annotated_url = None
    if len(results) > 0:
        annotated_img = results[0].plot()
        random_id = random.randint(1000, 9999)
        filename = f"annotated_{random_id}.jpg"
        save_path = os.path.join("captured_images", filename)
        cv2.imwrite(save_path, annotated_img)
        annotated_url = f"http://localhost:8000/static/images/{filename}"
    
    # Sınıflandırma (Classification) modeli kullanılıyorsa:
    if hasattr(results[0], 'probs') and getattr(results[0], 'probs', None) is not None:
        probs = results[0].probs
        top1_index = probs.top1
        top1_conf = probs.top1conf.item() * 100
        class_name = results[0].names[top1_index]
        return {"analysis_result": class_name, "confidence_score": round(top1_conf, 1), "annotated_url": annotated_url}
    
    # Tespit (Detection) modeli kullanılıyorsa:
    if hasattr(results[0], 'boxes') and getattr(results[0], 'boxes', None) is not None and len(results[0].boxes) > 0:
        # En yüksek güvenli kutuyu al
        box = results[0].boxes[0]
        conf = box.conf.item() * 100
        class_name = results[0].names[int(box.cls.item())]
        return {"analysis_result": class_name, "confidence_score": round(conf, 1), "annotated_url": annotated_url}
        
    return {"analysis_result": "No_Detection", "confidence_score": 0.0, "annotated_url": annotated_url}

def run_edge_loop():
    print("🚜 [EDGE WORKER] Gerçek Donanım Döngüsü Başladı!")
    print(f"🤖 Yapay Zeka Modu: {'GERÇEK MODEL (YOLO)' if USE_REAL_MODEL else 'SİMÜLASYON (LLM)'}")
    print("-------------------------------------------------")
    
    # Veritabanından gerçek bitki noktalarını al (Simülasyon için)
    conn = get_db_connection()
    c = conn.cursor()
    c.execute("SELECT * FROM points WHERE device_id = 1")
    plants = c.fetchall()
    
    # 5 adet tarama noktası belirle (3 boş toprak, 2 bitki noktası)
    scan_points = [
        {"x": 0, "y": 0, "z": 0, "is_plant": False},
        {"x": 100, "y": 0, "z": 0, "is_plant": False},
    ]
    
    for p in plants:
        scan_points.append({"x": p[4], "y": p[5], "z": p[6], "is_plant": True, "name": p[3]})
        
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
                plant_name = pt.get('name', 'Unknown')
                vision_result = analyze_with_yolo(img_path, plant_name)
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

            # Bitkinin adını ve sağlık durumunu Digital Twin (veritabanı) üzerinde güncelle
            plant_x = float(pt['x'] if isinstance(pt['x'], (int, float)) else 0.0)
            plant_y = float(pt['y'] if isinstance(pt['y'], (int, float)) else 0.0)
            
            # YOLO sınıf ismini temizle (örneğin 'sugarbeets - v1 ...' -> 'Sugarbeets')
            detected_raw_name = vision_result["analysis_result"]
            detected_clean_name = detected_raw_name.split('-')[0].strip().capitalize()
            if detected_clean_name == "No_detection":
                detected_clean_name = "Unknown"
                
            new_stage = 'planted' if is_healthy else 'infected'
            
            # annotated_url yoksa dummy_url kullan
            final_url = vision_result.get("annotated_url") or dummy_url
            
            c.execute("UPDATE points SET plant_stage = ?, name = ?, openfarm_slug = ?, latest_image_url = ?, treatment_sequence_id = ? WHERE x = ? AND y = ?", 
                      (new_stage, detected_clean_name, detected_clean_name.lower(), final_url, treatment_seq_id, plant_x, plant_y))
            
            # Fotoğrafı ve Analiz Sonucunu Buluta (DB) Gönder
            img_name = f"Edge_Scan_{vision_result['analysis_result']}_{idx}"
            c.execute(
                "INSERT INTO images (device_id, name, url, analysis_result, confidence_score, treatment_sequence_id) VALUES (?, ?, ?, ?, ?, ?)",
                (device_id, img_name, final_url, vision_result["analysis_result"], vision_result["confidence_score"], treatment_seq_id)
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
