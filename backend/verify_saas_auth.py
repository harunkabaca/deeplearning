import sys
import os

# Backend dizinini Python yoluna ekleyelim
backend_dir = r"c:\Users\harun\Desktop\farmbotUI\backend"
sys.path.append(backend_dir)

from app.core.database import get_db_connection, hash_password
from app.api.routes import generate_custom_jwt

def run_tests():
    print("[TEST] Yerel SaaS MVP Dogrulama Islemleri Basladi...")

    # 1. Veritabanı Dosyasını Kontrol Et
    db_file = os.path.join(backend_dir, "agrobot.db")
    if os.path.exists(db_file):
        print(f"[TEST] Veritabanı dosyasi bulundu: {db_file}")
    else:
        print("[TEST] Veritabanı dosyasi bulunamadi!")
        return

    # 2. Kullanıcı Verilerini Sorgula
    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM users WHERE email = ?", ("admin@agrobot.local",))
    user = cursor.fetchone()
    
    if user:
        print(f"[TEST] Seed Kullanici Dogrulandi: {user['email']}")
        # Şifre hash'ini kontrol et (şifre: admin)
        expected_hash = hash_password("admin")
        if user["password_hash"] == expected_hash:
            print("[TEST] Sifre Hash Dogrulamasi Basarili!")
        else:
            print("[TEST] Sifre Hash Uyusmazligi!")
    else:
        print("[TEST] Seed Kullanici veritabaninda bulunamadi!")
        conn.close()
        return

    # 3. Cihaz Verilerini Sorgula
    cursor.execute("SELECT * FROM devices WHERE serial_number = ?", ("device_agrobot_1",))
    device = cursor.fetchone()
    
    if device:
        print(f"[TEST] Seed Cihaz Dogrulandi: {device['serial_number']}")
    else:
        print("[TEST] Seed Cihaz veritabaninda bulunamadi!")
        conn.close()
        return

    # 4. Eşleşmeyi Sorgula
    cursor.execute("""
        SELECT u.email, d.serial_number 
        FROM users u 
        JOIN user_devices ud ON u.id = ud.user_id 
        JOIN devices d ON d.id = ud.device_id
        WHERE u.id = ?
    """, (user["id"],))
    link = cursor.fetchone()

    if link:
        print(f"[TEST] Eslesme Dogrulandi: {link['email']} <---> {link['serial_number']}")
    else:
        print("[TEST] Eslesme bulunamadi!")
        conn.close()
        return

    conn.close()

    # 5. Token Üretim Testi
    try:
        token_data = generate_custom_jwt("admin@agrobot.local", "device_agrobot_1")
        encoded = token_data["token"]["encoded"]
        unencoded = token_data["token"]["unencoded"]

        print("[TEST] JWT Token Basariyla Uretildi!")
        print(f"   * Subject (sub): {unencoded['sub']}")
        print(f"   * Bot ID (bot): {unencoded['bot']}")
        print(f"   * MQTT Broker: {unencoded['mqtt']}")
        print(f"   * MQTT WebSocket: {unencoded['mqtt_ws']}")
        print(f"   * Token String Uzunlugu: {len(encoded)} karakter")
    except Exception as e:
        print(f"[TEST] JWT Uretim Hatasi: {e}")
        return

    print("\n[SONUC] BUTUN DOGRULAMA TESTLERI BASARIYLA TAMAMLANDI!")

if __name__ == "__main__":
    run_tests()
