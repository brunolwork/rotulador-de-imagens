import io

from fastapi import FastAPI, File, UploadFile
from PIL import Image, ImageOps
from ultralytics import YOLO

app = FastAPI(title="Serviço de pré-rotulação")

# Modelo pequeno e rápido, pré-treinado em 80 classes de objetos comuns
model = YOLO("yolo11n.pt")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/predict")
async def predict(file: UploadFile = File(...), conf: float = 0.25):
    data = await file.read()

    # exif_transpose respeita a rotação da foto, igual ao navegador
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    width, height = image.size

    result = model.predict(image, conf=conf, verbose=False)[0]

    boxes = []
    for box in result.boxes:
        x1, y1, x2, y2 = box.xyxy[0].tolist()
        boxes.append(
            {
                "label": result.names[int(box.cls[0])],
                "confidence": round(float(box.conf[0]), 3),
                # proporções de 0 a 1, o mesmo formato que a API .NET já guarda
                "x": round(x1 / width, 5),
                "y": round(y1 / height, 5),
                "width": round((x2 - x1) / width, 5),
                "height": round((y2 - y1) / height, 5),
            }
        )

    return {"boxes": boxes}