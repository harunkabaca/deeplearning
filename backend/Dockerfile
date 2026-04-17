# Kararlı sürüm olan Python 3.13 kullanıyoruz
FROM python:3.13-slim

# Çalışma dizinini ayarla
WORKDIR /app

# Sistem bağımlılıklarını kur (SSL için gerekli)
RUN apt-get update && apt-get install -y libssl-dev gcc

# Kütüphane listesini kopyala ve kur
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Tüm kodu kopyala
COPY . .

# Yeni hali:
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]