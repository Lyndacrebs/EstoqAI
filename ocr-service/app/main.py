import os
from contextlib import asynccontextmanager
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile

load_dotenv()

from .pipeline import get_ocr_engine, processar_nota_fiscal  # noqa: E402
from .schemas import NotaFiscalOutput  # noqa: E402

TIPOS_ACEITOS = {"image/jpeg", "image/png", "image/webp", "application/pdf"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Pré-carrega o PaddleOCR na inicialização para acelerar a primeira leitura
    get_ocr_engine()
    yield


app = FastAPI(
    title="EstoqAI OCR Service",
    description="Pipeline híbrido (OpenCV + PaddleOCR + Ollama) para leitura de notas fiscais.",
    version="1.0.0",
    lifespan=lifespan,
)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "ollama_model": os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b"),
    }


@app.post("/ler-nota", response_model=NotaFiscalOutput)
async def ler_nota(arquivo: UploadFile = File(...)):
    if arquivo.content_type and arquivo.content_type not in TIPOS_ACEITOS:
        raise HTTPException(
            status_code=400,
            detail="Formato não suportado. Envie JPG, PNG, WEBP ou PDF.",
        )

    conteudo = await arquivo.read()
    if not conteudo:
        raise HTTPException(status_code=400, detail="Arquivo vazio.")

    try:
        return await processar_nota_fiscal(
            conteudo_bytes=conteudo,
            filename=arquivo.filename or "nota.jpg",
            content_type=arquivo.content_type or "",
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Erro ao processar nota fiscal: {exc}") from exc
