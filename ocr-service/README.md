# EstoqAI — Microsserviço de OCR (`ocr-service`)

Pipeline híbrido 100% local e gratuito para leitura de notas fiscais (JPG, PNG, WEBP e PDF) otimizado para **CPU com até 8 GB de RAM**:

1. **Pré-processamento (`OpenCV` + `pypdfium2`):** converte PDF em imagem (sem precisar instalar Poppler), redimensiona fotos grandes e melhora contraste (CLAHE).
2. **OCR (`PaddleOCR`):** extrai texto e score de confiança visual por linha em CPU.
3. **Estruturação (`Ollama` + `qwen2.5:1.5b`):** transforma o texto do OCR em JSON estruturado via *Structured Outputs*.
4. **Validação Lógica:** valida CNPJ (módulo 11), `quantidade * preço_unitário == preço_total` e soma dos itens vs. total da nota para compor a `acuracia_geral`.

---

## Pré-requisitos Externos

1. **Python 3.10 ou 3.11** (recomendado para compatibilidade imediata do `paddlepaddle`).
2. **Ollama** instalado na máquina: https://ollama.com/download

---

## Passo a Passo de Instalação e Execução

### 1. Instalar e baixar o modelo no Ollama
```bash
ollama pull qwen2.5:1.5b
```
*(O `qwen2.5:1.5b` consome ~1.1 GB de RAM. Se sua máquina tiver folga de memória, você pode usar `ollama pull qwen2.5:3b` e ajustar `OLLAMA_MODEL=qwen2.5:3b` no `.env`.)*

### 2. Configurar o ambiente Python
Dentro da pasta `EstoqAI-main/ocr-service`:
```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

### 3. Subir o microsserviço OCR
```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000
```
*(Na primeira execução, o PaddleOCR baixa automaticamente os modelos de português ~15 MB.)*

### 4. Configurar o Backend Node.js
No arquivo `backend/.env`, adicione:
```env
OCR_SERVICE_URL=http://127.0.0.1:8000
OCR_TIMEOUT_MS=120000
```
Depois, suba o backend e o frontend normalmente.
