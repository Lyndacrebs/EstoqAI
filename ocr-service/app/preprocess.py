import io
import os
from typing import List
import cv2
import numpy as np
from PIL import Image
import pypdfium2 as pdfium

MAX_IMAGE_SIDE = int(os.getenv("MAX_IMAGE_SIDE", "1800"))
PDF_MAX_PAGES = int(os.getenv("PDF_MAX_PAGES", "3"))
PDF_DPI = int(os.getenv("PDF_DPI", "200"))


def _redimensionar(img: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    maior_lado = max(h, w)
    if maior_lado <= MAX_IMAGE_SIDE:
        return img
    escala = MAX_IMAGE_SIDE / float(maior_lado)
    return cv2.resize(img, (int(w * escala), int(h * escala)), interpolation=cv2.INTER_AREA)


def _melhorar_imagem(img_bgr: np.ndarray) -> np.ndarray:
    """
    Pré-processamento leve otimizado para CPU:
    - Redimensiona imagens gigantes de celular para economizar RAM e tempo
    - Aplica CLAHE no canal de luminância para melhorar contraste de papel térmico/fotos escuras
    - Mantém 3 canais BGR (formato nativo do PaddleOCR)
    """
    img = _redimensionar(img_bgr)
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l_channel, a_channel, b_channel = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    l_enhanced = clahe.apply(l_channel)
    merged = cv2.merge((l_enhanced, a_channel, b_channel))
    return cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)


def carregar_paginas(conteudo_bytes: bytes, filename: str, content_type: str = "") -> List[np.ndarray]:
    """
    Recebe bytes de JPG, PNG, WEBP ou PDF e retorna uma lista de imagens BGR prontas para o PaddleOCR.
    Para PDF, usa pypdfium2 (não exige Poppler instalado no sistema).
    """
    ext = os.path.splitext(filename or "")[1].lower()
    eh_pdf = ext == ".pdf" or content_type == "application/pdf"

    imagens: List[np.ndarray] = []

    if eh_pdf:
        pdf = pdfium.PdfDocument(conteudo_bytes)
        total_paginas = min(len(pdf), PDF_MAX_PAGES)
        escala = PDF_DPI / 72.0
        for i in range(total_paginas):
            pagina = pdf[i]
            bitmap = pagina.render(scale=escala)
            pil_img = bitmap.to_pil().convert("RGB")
            img_bgr = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
            imagens.append(_melhorar_imagem(img_bgr))
        pdf.close()
    else:
        pil_img = Image.open(io.BytesIO(conteudo_bytes)).convert("RGB")
        img_bgr = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
        imagens.append(_melhorar_imagem(img_bgr))

    return imagens
