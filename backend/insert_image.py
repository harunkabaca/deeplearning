import sqlite3
conn = sqlite3.connect('backend/agrobot.db')
c = conn.cursor()
try:
    c.execute("INSERT INTO images (device_id, name, url) VALUES (1, 'Sera Domates Foto', 'https://images.unsplash.com/photo-1592841200221-a6898f307baa?q=80&w=600')")
    conn.commit()
    print("inserted dummy image")
except Exception as e:
    print(e)
conn.close()
