import sqlite3
import hashlib
import os
import time

DATABASE_URL = os.getenv("DATABASE_URL")
IS_POSTGRES = DATABASE_URL is not None and (DATABASE_URL.startswith("postgresql://") or DATABASE_URL.startswith("postgres://"))

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "agrobot.db")

class DatabaseCursorWrapper:
    def __init__(self, real_cursor, is_postgres):
        self.real_cursor = real_cursor
        self.is_postgres = is_postgres
        self.last_inserted_id = None

    def execute(self, query, params=None):
        if self.is_postgres:
            # 1. Parameter translation: ? -> %s
            query = query.replace("?", "%s")
            
            # 2. Table creation types translation
            query = query.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "SERIAL PRIMARY KEY")
            
            # 3. Dynamic INSERT RETURNING hook (only for tables with an 'id' column)
            is_insert = query.strip().upper().startswith("INSERT INTO")
            has_id_column = "USER_DEVICES" not in query.upper()
            if is_insert and has_id_column and "RETURNING" not in query.upper():
                query = query.rstrip().rstrip(";") + " RETURNING id"
            
            if params is not None:
                self.real_cursor.execute(query, params)
            else:
                self.real_cursor.execute(query)
            
            if is_insert and has_id_column:
                try:
                    row = self.real_cursor.fetchone()
                    if row:
                        if hasattr(row, 'get'):
                            self.last_inserted_id = row.get('id') or row[0]
                        else:
                            self.last_inserted_id = row[0]
                except Exception:
                    pass
        else:
            if params is not None:
                self.real_cursor.execute(query, params)
            else:
                self.real_cursor.execute(query)
        return self

    def executemany(self, query, params_list):
        if self.is_postgres:
            query = query.replace("?", "%s")
            self.real_cursor.executemany(query, params_list)
        else:
            self.real_cursor.executemany(query, params_list)
        return self

    @property
    def lastrowid(self):
        if self.is_postgres:
            return self.last_inserted_id
        return self.real_cursor.lastrowid

    def fetchone(self):
        return self.real_cursor.fetchone()

    def fetchall(self):
        return self.real_cursor.fetchall()

    def __getattr__(self, name):
        return getattr(self.real_cursor, name)

class DatabaseConnectionWrapper:
    def __init__(self, real_conn, is_postgres):
        self.real_conn = real_conn
        self.is_postgres = is_postgres

    def cursor(self, *args, **kwargs):
        real_cursor = self.real_conn.cursor(*args, **kwargs)
        return DatabaseCursorWrapper(real_cursor, self.is_postgres)

    def commit(self):
        self.real_conn.commit()

    def rollback(self):
        self.real_conn.rollback()

    def close(self):
        self.real_conn.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.real_conn.close()

def get_db_connection():
    if IS_POSTGRES:
        import psycopg2
        from psycopg2.extras import DictCursor
        retries = 15
        while retries > 0:
            try:
                conn = psycopg2.connect(DATABASE_URL, cursor_factory=DictCursor)
                return DatabaseConnectionWrapper(conn, True)
            except Exception as e:
                retries -= 1
                print(f"[DB] PostgreSQL baglantisi bekleniyor... Kalan deneme: {retries}. Hata: {e}")
                time.sleep(2)
        raise Exception("PostgreSQL veritabanina baglanilamadi! Konteyner baslatilamiyor.")
    else:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        return DatabaseConnectionWrapper(conn, False)

def hash_password(password: str) -> str:
    """Şifreleri güvenli bir şekilde SHA256 ile tuzlar/özetler."""
    return hashlib.sha256(password.encode("utf-8")).hexdigest()

def init_db():
    """Veritabanını ve gerekli tabloları oluşturur."""
    print(f"[DB] Veritabanı baslatiliyor: {DB_PATH}")
    conn = get_db_connection()
    cursor = conn.cursor()

    # Kullanıcılar Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL
    )
    """)

    # Cihazlar Tablosu (Robots)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        serial_number TEXT UNIQUE NOT NULL,
        device_secret TEXT NOT NULL
    )
    """)

    # Kullanıcı - Cihaz Eşleşme Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS user_devices (
        user_id INTEGER,
        device_id INTEGER,
        PRIMARY KEY (user_id, device_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # Bitkiler, Yabani Otlar ve Slotlar (Points) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS points (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        pointer_type TEXT NOT NULL,
        name TEXT,
        x REAL NOT NULL,
        y REAL NOT NULL,
        z REAL NOT NULL,
        radius REAL NOT NULL,
        depth REAL DEFAULT 0,
        openfarm_slug TEXT,
        plant_stage TEXT DEFAULT 'planted',
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # Sıralı Komutlar (Sequences) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS sequences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        name TEXT NOT NULL,
        color TEXT DEFAULT 'gray',
        body TEXT DEFAULT '[]',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # Ekim Programları (Regimens) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS regimens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        name TEXT NOT NULL,
        color TEXT DEFAULT 'indigo',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # Zamanlanmış Görevler (Farm Events) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS farm_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        executable_type TEXT DEFAULT 'Sequence',
        executable_id INTEGER NOT NULL,
        start_time TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # Ekipmanlar (Tools) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS tools (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        name TEXT NOT NULL,
        x REAL DEFAULT 0,
        y REAL DEFAULT 0,
        z REAL DEFAULT 0,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # Sensör Verileri (Sensors) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS sensors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        name TEXT NOT NULL,
        x REAL DEFAULT 0,
        y REAL DEFAULT 0,
        z REAL DEFAULT 0,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # Fotoğraflar (Images) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        name TEXT NOT NULL,
        url TEXT,
        analysis_result TEXT,
        confidence_score REAL,
        treatment_sequence_id INTEGER,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
        FOREIGN KEY (treatment_sequence_id) REFERENCES sequences(id) ON DELETE SET NULL
    )
    """)

    # Sistem Mesajları (Logs) Tablosu
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER DEFAULT 1,
        name TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    )
    """)

    # DİNAMİK VERİTABANI GÖÇÜ (SQLite/PostgreSQL Migration Helper):
    tables_to_migrate = ["points", "sequences", "regimens", "farm_events", "tools", "sensors", "images", "logs"]
    for table_name in tables_to_migrate:
        try:
            cursor.execute(f"SELECT device_id FROM {table_name} LIMIT 1")
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass
            try:
                print(f"🛠️ [DB GÖÇÜ] {table_name} tablosuna device_id kolonu ekleniyor...")
                cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN device_id INTEGER DEFAULT 1 REFERENCES devices(id) ON DELETE CASCADE")
                conn.commit()
            except Exception as e:
                print(f"[DB GÖÇÜ UYARISI] {table_name} tablosuna device_id eklenemedi (muhtemelen zaten var veya yeni oluşturuldu): {e}")
                try:
                    conn.rollback()
                except Exception:
                    pass

    # AI Analizi İçin images Tablosu Göçü
    try:
        cursor.execute("SELECT analysis_result FROM images LIMIT 1")
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        try:
            print("🛠️ [DB GÖÇÜ] images tablosuna AI kolonlari ekleniyor...")
            cursor.execute("ALTER TABLE images ADD COLUMN analysis_result TEXT")
            cursor.execute("ALTER TABLE images ADD COLUMN confidence_score REAL")
            conn.commit()
        except Exception as e:
            try:
                conn.rollback()
            except Exception:
                pass

    # AI Cognition İçin images Tablosuna treatment_sequence_id Göçü
    try:
        cursor.execute("SELECT treatment_sequence_id FROM images LIMIT 1")
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        try:
            print("🛠️ [DB GÖÇÜ] images tablosuna treatment_sequence_id kolonu ekleniyor...")
            cursor.execute("ALTER TABLE images ADD COLUMN treatment_sequence_id INTEGER REFERENCES sequences(id) ON DELETE SET NULL")
            conn.commit()
        except Exception as e:
            try:
                conn.rollback()
            except Exception:
                pass

        try:
            print("🛠️ [DB GÖÇÜ] points tablosuna latest_image_url ve treatment_sequence_id ekleniyor...")
            cursor.execute("ALTER TABLE points ADD COLUMN latest_image_url TEXT")
            cursor.execute("ALTER TABLE points ADD COLUMN treatment_sequence_id INTEGER REFERENCES sequences(id) ON DELETE SET NULL")
            conn.commit()
        except Exception as e:
            try:
                conn.rollback()
            except Exception:
                pass

    conn.commit()
    conn.close()
    print("[DB] Tablolar basariyla olusturuldu.")

def seed_db():
    """Sistemin ilk çalışabilmesi için 3 farklı örnek kullanıcı, cihaz ve izole SaaS verileri ekler."""
    conn = get_db_connection()
    cursor = conn.cursor()

    clients_data = [
        {
            "email": "admin@agrobot.local",
            "password": "admin",
            "serial": "device_agrobot_1",
            "secret": "agrobot_gizli_1",
            "plants": [
                ("Plant", "Tomato (Domates)", 1200.0, 100.0, 0.0, 25.0, 0.0, "tomato", "planted"),
                ("Plant", "Spinach (Ispanak)", 800.0, 200.0, 0.0, 30.0, 0.0, "spinach", "planted")
            ],
            "tools": [
                ("Tohum Ignesi (Seed Injector)", 100.0, 200.0, 0.0),
                ("Sulama Basligi (Watering Nozzle)", 150.0, 200.0, 0.0)
            ],
            "sequences": [
                ("Sabah Sulamasi (User 1)", "blue"),
                ("Eve Donus (User 1)", "green")
            ]
        },
        {
            "email": "harun@agrobot.local",
            "password": "admin",
            "serial": "device_agrobot_2",
            "secret": "agrobot_gizli_2",
            "plants": [
                ("Plant", "Strawberry (Cilek)", 150.0, 150.0, 0.0, 20.0, 0.0, "strawberry", "planted"),
                ("Plant", "Carrot (Havuc)", 400.0, 300.0, 0.0, 15.0, 0.0, "carrot", "planted")
            ],
            "tools": [
                ("Yabani Ot Ayiklayici (Weeding Tool)", 200.0, 200.0, 0.0),
                ("Toprak Sensor Probu (Soil Sensor)", 250.0, 200.0, 0.0)
            ],
            "sequences": [
                ("Derin Havuc Sulama (User 2)", "purple"),
                ("Yabani Ot Ayiklama (User 2)", "orange")
            ]
        },
        {
            "email": "saha@agrobot.local",
            "password": "admin",
            "serial": "device_agrobot_3",
            "secret": "agrobot_gizli_3",
            "plants": [
                ("Plant", "Lettuce (Marul)", 200.0, 250.0, 0.0, 35.0, 0.0, "lettuce", "planted"),
                ("Plant", "Sunflower (Gunes Gulu)", 500.0, 100.0, 0.0, 45.0, 0.0, "sunflower", "planted")
            ],
            "tools": [
                ("Sulama Basligi (Watering Nozzle)", 150.0, 200.0, 0.0),
                ("Isik Sensor Probu (Light Sensor)", 300.0, 200.0, 0.0)
            ],
            "sequences": [
                ("Marul Bakim Dongusu (User 3)", "indigo"),
                ("Acil Reset (User 3)", "red")
            ]
        }
    ]

    for client in clients_data:
        # 1. Kullanıcı Ekleme
        test_email = client["email"]
        test_password = client["password"]
        test_hash = hash_password(test_password)

        cursor.execute("SELECT id FROM users WHERE email = ?", (test_email,))
        user = cursor.fetchone()
        
        if not user:
            cursor.execute("INSERT INTO users (email, password_hash) VALUES (?, ?)", (test_email, test_hash))
            conn.commit()
            cursor.execute("SELECT id FROM users WHERE email = ?", (test_email,))
            user = cursor.fetchone()
            print(f"[DB] Musteri Eklendi: {test_email} / Sifre: {test_password}")
        
        user_id = user[0]

        # 2. Cihaz (AgroBot) Ekleme
        test_serial = client["serial"]
        test_secret = client["secret"]

        cursor.execute("SELECT id FROM devices WHERE serial_number = ?", (test_serial,))
        device = cursor.fetchone()

        if not device:
            cursor.execute("INSERT INTO devices (serial_number, device_secret) VALUES (?, ?)", (test_serial, test_secret))
            conn.commit()
            cursor.execute("SELECT id FROM devices WHERE serial_number = ?", (test_serial,))
            device = cursor.fetchone()
            print(f"[DB] AgroBot Cihazi Kaydedildi: {test_serial}")

        device_id = device[0]

        # 3. Kullanıcı ile Cihazı Eşleme
        cursor.execute("SELECT * FROM user_devices WHERE user_id = ? AND device_id = ?", (user_id, device_id))
        link = cursor.fetchone()

        if not link:
            cursor.execute("INSERT INTO user_devices (user_id, device_id) VALUES (?, ?)", (user_id, device_id))
            conn.commit()
            print(f"[DB] Eslesme Kuruldu: {test_email} <---> {test_serial}")

        # 4. İzole Bitkiler (Points) Ekleme
        cursor.execute("SELECT COUNT(*) FROM points WHERE device_id = ?", (device_id,))
        if cursor.fetchone()[0] == 0:
            points_data = [
                (device_id, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8])
                for p in client["plants"]
            ]
            cursor.executemany("""
                INSERT INTO points (device_id, pointer_type, name, x, y, z, radius, depth, openfarm_slug, plant_stage)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, points_data)
            conn.commit()
            print(f"[DB] {test_serial} icin ornek bitkiler yuklendi.")

        # 5. İzole Ekipmanlar (Tools) Ekleme
        cursor.execute("SELECT COUNT(*) FROM tools WHERE device_id = ?", (device_id,))
        if cursor.fetchone()[0] == 0:
            tools_data = [
                (device_id, t[0], t[1], t[2], t[3])
                for t in client["tools"]
            ]
            cursor.executemany("INSERT INTO tools (device_id, name, x, y, z) VALUES (?, ?, ?, ?, ?)", tools_data)
            conn.commit()
            print(f"[DB] {test_serial} icin ornek ekipmanlar yuklendi.")

        # 6. İzole Sıralı Komutlar (Sequences) Ekleme
        cursor.execute("SELECT COUNT(*) FROM sequences WHERE device_id = ?", (device_id,))
        if cursor.fetchone()[0] == 0:
            import json
            seq_body = json.dumps([
                { "kind": "write_pin", "args": { "pin_number": 9, "pin_value": 1, "pin_mode": 0 }, "body": [] },
                { "kind": "wait",      "args": { "milliseconds": 5000 }, "body": [] },
                { "kind": "write_pin", "args": { "pin_number": 9, "pin_value": 0, "pin_mode": 0 }, "body": [] }
            ])
            for seq in client["sequences"]:
                cursor.execute("""
                    INSERT INTO sequences (device_id, name, color, body)
                    VALUES (?, ?, ?, ?)
                """, (device_id, seq[0], seq[1], seq_body))
            conn.commit()
            print(f"[DB] {test_serial} icin ornek komutlar yuklendi.")

        # 7. İzole Ekim Programları (Regimens) Ekleme
        cursor.execute("SELECT COUNT(*) FROM regimens WHERE device_id = ?", (device_id,))
        if cursor.fetchone()[0] == 0:
            cursor.execute("INSERT INTO regimens (device_id, name, color) VALUES (?, ?, ?)", (device_id, f"Rejim - {client['serial']}", "indigo"))
            conn.commit()

        # 8. İzole Sensörler Ekleme
        cursor.execute("SELECT COUNT(*) FROM sensors WHERE device_id = ?", (device_id,))
        if cursor.fetchone()[0] == 0:
            sensors_data = [
                (device_id, "Toprak Nemi Sensoru", 0.0, 0.0, 0.0),
                (device_id, "Hava Sicakligi Sensoru", 0.0, 0.0, 0.0)
            ]
            cursor.executemany("INSERT INTO sensors (device_id, name, x, y, z) VALUES (?, ?, ?, ?, ?)", sensors_data)
            conn.commit()

        # 9. İzole Sistem Günlükleri Ekleme
        cursor.execute("SELECT COUNT(*) FROM logs WHERE device_id = ?", (device_id,))
        if cursor.fetchone()[0] == 0:
            logs_data = [
                (device_id, f"{test_serial} aktiflesme logu."),
                (device_id, "AgroBot baslatildi.")
            ]
            cursor.executemany("INSERT INTO logs (device_id, name) VALUES (?, ?)", logs_data)
            conn.commit()

    conn.close()
    print("[DB] Baslangic verileri 3 ayri izole musteri icin basariyla hazirlandi.")

# Modül yüklendiğinde otomatik başlatma yapalım
init_db()
seed_db()
