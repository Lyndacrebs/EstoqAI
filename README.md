# EstoqAI

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![Python](https://img.shields.io/badge/Python-3.10--3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-OCR_Service-009688?logo=fastapi&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-Local_AI-000000)

Sistema web de gestão de estoque com **leitura automática de notas fiscais** (fotos e PDFs) utilizando visão computacional e IA **100% locais e gratuitas**, sem dependência de APIs pagas ou consultas externas à SEFAZ.

---

## Sumário

- [Funcionalidades](#funcionalidades)
- [Arquitetura](#arquitetura)
- [Tecnologias Utilizadas](#tecnologias-utilizadas)
- [Pré-requisitos](#pré-requisitos)
- [Instalação e Execução](#instalação-e-execução)
- [Variáveis de Ambiente](#variáveis-de-ambiente)
- [Estrutura do Projeto](#estrutura-do-projeto)
- [Solução de Problemas](#solução-de-problemas)

---

## Funcionalidades

- **Leitura inteligente de notas fiscais:** aceita imagens (`JPG`, `PNG`, `WEBP`) e arquivos `PDF`, extraindo fornecedor, CNPJ, itens, quantidades, unidades e valores unitários.
- **Cálculo de acurácia:** combina a confiança visual do OCR com validações matemáticas (dígito verificador do CNPJ e conferência de totais).
- **Entrada de estoque em etapas seguras:** leitura da nota, revisão humana, cadastro de produtos novos com reserva de código de barras e finalização em transação única.
- **Gestão completa de estoque:** cadastro de produtos, controle de saídas, dashboard de indicadores, controle de usuários por perfil e histórico de auditoria.

---

## Arquitetura

O EstoqAI opera com três serviços independentes rodando localmente:

```text
┌───────────────────┐      HTTP (REST)      ┌───────────────────┐      HTTP (Multipart)     ┌─────────────────────────┐
│     Frontend      │ ────────────────────► │      Backend      │ ────────────────────────► │       OCR Service       │
│  React + Vite     │      :3001/api        │  Node.js Express  │        :8000/ler-nota     │  FastAPI + PaddleOCR    │
│  (porta 5173)     │ ◄──────────────────── │  (porta 3001)     │ ◄──────────────────────── │  (porta 8000)           │
└───────────────────┘                       └─────────┬─────────┘                           └────────────┬────────────┘
                                                      │                                                  │
                                                      ▼                                                  ▼
                                              ┌───────────────┐                                 ┌─────────────────┐
                                              │  Banco SQLite │                                 │  Ollama (Local) │
                                              │  + Uploads    │                                 │  qwen2.5:1.5b   │
                                              └───────────────┘                                 │  (porta 11434)  │
                                                                                                └─────────────────┘
```

| Serviço | Pasta | Porta Padrão | Responsabilidade |
| :--- | :--- | :--- | :--- |
| **Frontend** | `frontend/` | `5173` | Interface web para operação do estoque e revisão de notas |
| **Backend** | `backend/` | `3001` | API principal, autenticação JWT, regras de negócio e banco de dados |
| **OCR Service** | `ocr-service/` | `8000` | Pré-processamento de imagem/PDF, OCR e estruturação dos dados em JSON |

---

## Tecnologias Utilizadas

- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Node.js, Express, Multer, JWT, SQLite
- **OCR Service:** Python, FastAPI, Uvicorn, OpenCV, `pypdfium2`, PaddleOCR, Pydantic, Ollama (`qwen2.5:1.5b`)

---

## Pré-requisitos

Certifique-se de ter instalado em sua máquina:

- [Node.js](https://nodejs.org/) (versão `18` ou superior)
- [Python](https://www.python.org/downloads/) (versão `3.10`, `3.11` ou `3.12`)
- [Ollama](https://ollama.com/download) (para executar o modelo de IA localmente)

> **Requisitos de hardware:** o pipeline foi otimizado para rodar apenas em **CPU** com até **8 GB de RAM**, usando o modelo leve `qwen2.5:1.5b` (~1,1 GB de RAM).

---

## Instalação e Execução

Para rodar o sistema completo, você precisará de **3 terminais abertos** (um para cada serviço).

### 1. Configurar o modelo de IA no Ollama

Com o Ollama instalado, baixe o modelo padrão executando no terminal:

```bash
ollama pull qwen2.5:1.5b
```

> No Windows e macOS, o Ollama já inicia automaticamente em segundo plano. No Linux, caso o serviço não esteja ativo, execute `ollama serve` em um terminal separado.
>
> *Opcional:* se sua máquina tiver RAM sobrando e você desejar maior precisão na estruturação dos itens, baixe o `qwen2.5:3b` (`ollama pull qwen2.5:3b`) e atualize `OLLAMA_MODEL` no `.env` do `ocr-service`.

---

### 2. Configurar e iniciar o OCR Service (Terminal 1)

Entre na pasta do microsserviço:

```bash
cd ocr-service
```

Crie o arquivo `.env` a partir do modelo:

```bash
# Windows (PowerShell / CMD)
copy .env.example .env

# Linux / macOS
cp .env.example .env
```

Crie e ative o ambiente virtual Python:

```bash
python -m venv .venv

# Windows (PowerShell)
.\.venv\Scripts\Activate.ps1

# Windows (CMD)
.venv\Scripts\activate.bat

# Linux / macOS
source .venv/bin/activate
```

Instale as dependências:

```bash
pip install -r requirements.txt
pip install setuptools
```

> O pacote `setuptools` é necessário especialmente no **Python 3.12** para o funcionamento do PaddlePaddle.

Inicie o serviço de OCR:

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- Na **primeira execução**, o PaddleOCR fará o download automático dos modelos (~15 MB). Aguarde até aparecer `Application startup complete`.
- **Verificação:** acesse `http://127.0.0.1:8000/health` no navegador. A resposta esperada é:
  ```json
  { "status": "ok", "ollama_model": "qwen2.5:1.5b" }
  ```

---

### 3. Configurar e iniciar o Backend (Terminal 2)

Em um **novo terminal**, entre na pasta do backend e instale as dependências:

```bash
cd backend
npm install
```

Crie o arquivo `.env` a partir do `.env.example` (caso ainda não exista):

```bash
# Windows
copy .env.example .env

# Linux / macOS
cp .env.example .env
```

Garanta que o `backend/.env` contenha a configuração de conexão com o OCR:

```env
PORT=3001
JWT_SECRET=troque-por-um-texto-longo-e-aleatorio
CORS_ORIGIN=http://localhost:5173,http://127.0.0.1:5173
TZ=America/Sao_Paulo

OCR_SERVICE_URL=http://127.0.0.1:8000
OCR_TIMEOUT_MS=120000
```

Inicie a API:

```bash
npm run dev
```

---

### 4. Iniciar o Frontend (Terminal 3)

Em um **terceiro terminal**, entre na pasta do frontend e instale as dependências:

```bash
cd frontend
npm install
```

Crie o arquivo `.env` a partir do `.env.example` (se necessário) e inicie a aplicação:

```bash
npm run dev
```

Abra o navegador em **`http://localhost:5173`** e utilize a tela **Nova Entrada** para testar a leitura de uma nota fiscal.

---

## Variáveis de Ambiente

### `ocr-service/.env`

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Endereço da API local do Ollama |
| `OLLAMA_MODEL` | `qwen2.5:1.5b` | Modelo usado para estruturar o texto do OCR em JSON |
| `OLLAMA_TIMEOUT_S` | `90` | Tempo máximo de espera pela resposta do Ollama (em segundos) |
| `MAX_IMAGE_SIDE` | `1800` | Dimensão máxima (px) para redimensionamento da imagem (economia de RAM) |

### `backend/.env`

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `PORT` | `3001` | Porta do servidor Express |
| `JWT_SECRET` | — | Chave secreta para assinatura de tokens JWT |
| `CORS_ORIGIN` | `http://localhost:5173` | Origens permitidas pelo CORS |
| `OCR_SERVICE_URL` | `http://127.0.0.1:8000` | URL do microsserviço de OCR |
| `OCR_TIMEOUT_MS` | `120000` | Timeout da requisição de leitura da nota (em milissegundos) |

---

## Estrutura do Projeto

```text
EstoqAI/
├── backend/                  # API REST em Node.js + Express
│   ├── src/
│   │   ├── controllers/      # Regras de entrada/saída das rotas
│   │   ├── database/         # Conexão e estrutura do banco SQLite
│   │   ├── middlewares/      # Autenticação JWT e upload de arquivos
│   │   ├── repositories/     # Consultas ao banco de dados
│   │   ├── routes/           # Definição dos endpoints
│   │   └── services/
│   │       └── ocrService.js # Integração HTTP com o ocr-service
│   └── .env.example
│
├── frontend/                 # Aplicação SPA em React + Vite
│   ├── src/
│   │   ├── components/       # Componentes de UI e layout
│   │   ├── pages/            # Telas (Dashboard, Nova Entrada, Produtos, etc.)
│   │   └── services/         # Cliente HTTP e camada de API
│   └── .env.example
│
├── ocr-service/              # Microsserviço de Visão Computacional / OCR
│   ├── app/
│   │   ├── main.py           # Servidor FastAPI (/ler-nota e /health)
│   │   ├── preprocess.py     # Conversão de PDF e melhoria de contraste (OpenCV)
│   │   ├── pipeline.py       # Orquestração PaddleOCR + Ollama
│   │   ├── validators.py     # Validação de CNPJ, somas e cálculo de acurácia
│   │   └── schemas.py        # Contratos JSON (Pydantic)
│   ├── requirements.txt
│   └── .env.example
│
└── README.md
```

---

## Solução de Problemas

- **Download do PaddleOCR travado no Windows:** clicar dentro da janela do PowerShell ativa o modo de seleção e pausa o processo. Clique no terminal e pressione `Enter` ou `Esc`. Se o download continuar parado por vários minutos, pressione `Ctrl + C` e execute o comando do `uvicorn` novamente.
- **Erro `ModuleNotFoundError: No module named 'setuptools'`:** com o `.venv` ativado, execute `pip install setuptools` e tente subir o `uvicorn` novamente.
- **Erro ao enviar nota fiscal (`Não foi possível ler a nota`):**
  1. Confirme se `http://127.0.0.1:8000/health` está respondendo.
  2. Verifique se o Ollama está em execução e se o modelo `qwen2.5:1.5b` foi baixado (`ollama list`).
  3. Em máquinas com CPU mais lenta, aumente `OCR_TIMEOUT_MS` no `backend/.env` e `OLLAMA_TIMEOUT_S` no `ocr-service/.env`.
- **Erro de permissão no PowerShell ao ativar o `.venv`:** execute `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` e tente ativar o ambiente virtual novamente.

### Erro `Read timed out` ou `Application startup failed` ao baixar modelos do PaddleOCR

Os modelos do PaddleOCR são baixados automaticamente na primeira execução a partir de um servidor na China (`paddleocr.bj.bcebos.com`), que pode sofrer lentidão ou bloqueio em redes corporativas e acadêmicas.

**Como resolver (escolha uma das opções):**

1. **Usar outra rede temporariamente (mais rápido):**
   - Conecte o computador ao roteador (4G/5G) do celular e rode o `uvicorn` novamente.
   - Assim que aparecer `Application startup complete`, você já pode voltar para a rede normal — os modelos ficam salvos localmente e não precisam ser baixados de novo.

2. **Download manual pelo navegador:**
   - Baixe os **3 arquivos** abaixo pelo navegador e salve cada `.tar` na sua pasta de destino correspondente (crie as pastas manualmente se ainda não existirem; **não é necessário extrair** os arquivos, o PaddleOCR faz isso ao iniciar):

   | Modelo | Link para download | Pasta de destino (Windows: `C:\Users\<SeuUsuario>\...` / Linux e macOS: `~/...`) |
   | :--- | :--- | :--- |
   | **1. Detecção** | `https://paddleocr.bj.bcebos.com/PP-OCRv3/english/en_PP-OCRv3_det_infer.tar` | `.paddleocr/whl/det/en/en_PP-OCRv3_det_infer/` |
   | **2. Reconhecimento (PT/Latin)** | `https://paddleocr.bj.bcebos.com/PP-OCRv3/multilingual/latin_PP-OCRv3_rec_infer.tar` | `.paddleocr/whl/rec/latin/latin_PP-OCRv3_rec_infer/` |
   | **3. Rotação/Ângulo** | `https://paddleocr.bj.bcebos.com/dygraph_v2.0/ch/ch_ppocr_mobile_v2.0_cls_infer.tar` | `.paddleocr/whl/cls/ch_ppocr_mobile_v2.0_cls_infer/` |

   - Depois de mover os 3 arquivos para as respectivas pastas, suba o serviço novamente:
     ```bash
     uvicorn app.main:app --host 127.0.0.1 --port 8000
     ```