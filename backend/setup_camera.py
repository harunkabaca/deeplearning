import cv2
import numpy as np
import os

os.makedirs('dummy_camera', exist_ok=True)

# 1. Toprak (Soil) resmi - Kahverengi
soil_img = np.zeros((400, 600, 3), dtype=np.uint8)
soil_img[:] = (30, 70, 100) # BGR: Kahverengi
cv2.imwrite('dummy_camera/soil.jpg', soil_img)

# 2. Bitki (Plant) resmi - Ortasında yeşil olan kahverengi zemin
plant_img = np.zeros((400, 600, 3), dtype=np.uint8)
plant_img[:] = (30, 70, 100) # BGR: Kahverengi
# Ortaya yeşil bir bitki çiz
cv2.circle(plant_img, (300, 200), 80, (0, 200, 0), -1) # BGR: Yeşil
cv2.imwrite('dummy_camera/plant.jpg', plant_img)

print("✅ Dummy resimler oluşturuldu (soil.jpg ve plant.jpg)")
