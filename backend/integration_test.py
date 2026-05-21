import sys
import os
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import get_db_connection

client = TestClient(app)

def test_integration():
    print("🧪 [INTEGRATION TEST] Container testi başlatılıyor...")
    
    # 1. Test: Token'sız GET /api/points (Geliştirici modu varsayılan device_id = 1)
    print("\n1️⃣ Test: Token'sız GET /api/points (Varsayılan Cihaz 1)")
    response = client.get("/api/points")
    assert response.status_code == 200, f"Hata: {response.text}"
    points = response.json()
    print(f"✅ Başarılı! Dönen bitki/koordinat sayısı: {len(points)}")
    
    # 2. Test: Giriş ve JWT üretimi
    print("\n2️⃣ Test: POST /login (JWT Üretimi ve Yetkilendirme)")
    email = "admin@agrobot.local"
    password = "admin"
    
    print(f"🔑 Giriş Bilgileri: {email} / {password}")
    login_payload = {"email": email, "password": password}
    response = client.post("/login", json=login_payload)
        
    assert response.status_code == 200, f"Login başarısız: {response.text}"
    token_data = response.json()
    token = token_data["token"]["encoded"]
    device_serial = token_data["token"]["unencoded"]["bot"]
    print(f"✅ Giriş Başarılı! Token: {token[:20]}... Cihaz: {device_serial}")
    
    # 3. Test: İkinci bir cihaz/kullanıcı oluşturup veri izolasyonunu doğrulamak
    print("\n3️⃣ Test: Çoklu Kullanıcı İzolasyonu ve Veri Güvenliği")
    headers = {"Authorization": f"Bearer {token}"}
    
    # Yeni bir bitki (point) ekle bu cihaz için
    point_payload = {
        "pointer_type": "Plant",
        "name": "SaaS Test Domatesi",
        "x": 120,
        "y": 240,
        "z": 0,
        "radius": 25,
        "depth": 0,
        "openfarm_slug": "tomato",
        "plant_stage": "planted"
    }
    response = client.post("/api/points", json=point_payload, headers=headers)
    assert response.status_code == 200, f"Point eklenemedi: {response.text}"
    new_point = response.json()
    print(f"✅ Cihaz {device_serial} için yeni bitki eklendi: ID={new_point['id']}, Ad={new_point['name']}")
    
    # Şimdi Token'sız (Varsayılan Cihaz 1) istek atıp bu yeni bitkinin gelmediğini, yani mükemmel bir izolasyon olduğunu doğrula!
    print("🔍 Cihaz 1'in bitkilerini çekip izolasyon kontrolü yapılıyor...")
    response_c1 = client.get("/api/points")
    points_c1 = response_c1.json()
    has_saas_tomato = any(p["id"] == new_point["id"] for p in points_c1)
    
    # Not: Cihaz 1 ve seeded kullanıcının cihazı aynı olabilir (device_agrobot_1). 
    # Eğer öyleyse, token'sız istekte bu domatesi bulabiliriz (çünkü varsayılan cihaz 1'dir).
    # İzolasyonu test etmek için farklı bir device_id (örneğin device_id = 999) içeren özel bir JWT token kullanalım!
    # Seed device 999 in the database so it decodes to a unique device_id (like 999) instead of falling back to 1!
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO devices (id, serial_number, device_secret) VALUES (999, 'device_agrobot_999', 'gizli_anahtar')")
    conn.commit()
    conn.close()

    print("🧪 İzolasyonu doğrulamak için özel bir 999 JWT Token üretiliyor...")
    from app.api.routes import generate_custom_jwt
    token_999_data = generate_custom_jwt("other_user@agrobot.com", "device_agrobot_999")
    token_999 = token_999_data["token"]["encoded"]
    headers_999 = {"Authorization": f"Bearer {token_999}"}
    
    # Cihaz 999'un bitkilerini çek ve boş olduğunu doğrula
    response_c999 = client.get("/api/points", headers=headers_999)
    points_c999 = response_c999.json()
    has_saas_tomato_999 = any(p["id"] == new_point["id"] for p in points_c999)
    assert not has_saas_tomato_999, "❌ GÜVENLİK İHLALİ: Cihaz 999, Cihaz 1'in bitkilerini görebiliyor!"
    print("✅ Mükemmel İzolasyon! Cihaz 999 bu bitkiyi göremiyor.")
    
    # Cihaz 1 için (doğru cihaz) bitkinin geldiğini doğrula
    response_c1_authenticated = client.get("/api/points", headers=headers)
    points_c1_auth = response_c1_authenticated.json()
    has_saas_tomato_correct = any(p["id"] == new_point["id"] for p in points_c1_auth)
    assert has_saas_tomato_correct, "❌ HATA: Cihaz 1 kendi eklediği bitkiyi göremiyor!"
    print("✅ Başarılı! Cihaz 1 kendi eklediği bitkiyi sorunsuz görebiliyor.")
    
    print("\n🎉 INTEGRATION TESTS COMPLETED SUCCESSFULLY! ALL PASS!")

if __name__ == "__main__":
    test_integration()
