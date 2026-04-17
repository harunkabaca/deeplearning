# node_modules ve vite dosyalarının olduğu dizin için
FROM node:20-slim

WORKDIR /app

# Ana dizindeki package.json dosyalarını kopyala
COPY package*.json ./
RUN npm install

# Diğer tüm frontend dosyalarını (src, public, vite.config vb.) kopyala
COPY . .

# Backend klasörünü imajın içine kopyalamasına gerek yok, onu görmezden gelebiliriz
# Ama basitlik için her şeyi kopyalayıp Vite'ı çalıştıralım
CMD ["npm", "run", "dev", "--", "--host"]