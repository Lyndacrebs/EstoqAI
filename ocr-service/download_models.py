import time
import urllib.request
from pathlib import Path

BASE_DIR = Path.home() / ".paddleocr" / "whl"

MODELS = [
    (
        "https://paddleocr.bj.bcebos.com/PP-OCRv3/english/en_PP-OCRv3_det_infer.tar",
        BASE_DIR / "det" / "en" / "en_PP-OCRv3_det_infer" / "en_PP-OCRv3_det_infer.tar",
    ),
    (
        "https://paddleocr.bj.bcebos.com/PP-OCRv3/multilingual/latin_PP-OCRv3_rec_infer.tar",
        BASE_DIR / "rec" / "latin" / "latin_PP-OCRv3_rec_infer" / "latin_PP-OCRv3_rec_infer.tar",
    ),
    (
        "https://paddleocr.bj.bcebos.com/dygraph_v2.0/ch/ch_ppocr_mobile_v2.0_cls_infer.tar",
        BASE_DIR / "cls" / "ch_ppocr_mobile_v2.0_cls_infer" / "ch_ppocr_mobile_v2.0_cls_infer.tar",
    ),
]


def baixar_com_retentativa(url: str, destino: Path, tentativas: int = 5) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)

    if destino.exists() and destino.stat().st_size > 0:
        print(f"[OK] Já existe: {destino.name}")
        return

    for tentativa in range(1, tentativas + 1):
        try:
            print(f"[{tentativa}/{tentativas}] Baixando {destino.name}...")
            with urllib.request.urlopen(url, timeout=60) as resp, open(destino, "wb") as f:
                while chunk := resp.read(1024 * 64):
                    f.write(chunk)
            print(f"[OK] Concluído: {destino.name}")
            return
        except Exception as e:
            print(f"[ERRO] Falha na tentativa {tentativa}: {e}")
            if destino.exists():
                destino.unlink()
            time.sleep(3)

    raise RuntimeError(f"Não foi possível baixar {url} após {tentativas} tentativas.")


if __name__ == "__main__":
    for url, destino in MODELS:
        baixar_com_retentativa(url, destino)
    print("\nTodos os modelos estão prontos! Agora rode o uvicorn.")