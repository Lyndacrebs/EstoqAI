import json
import os
import re
from typing import List, Tuple
import httpx
import numpy as np
from paddleocr import PaddleOCR

from .preprocess import carregar_paginas
from .schemas import (
    CampoCnpj,
    CampoNumero,
    CampoTexto,
    FornecedorOutput,
    ItemOutput,
    NotaFiscalOutput,
    NotaLLM,
)
from .validators import (
    buscar_confianca_texto,
    calcular_acuracia_geral,
    formatar_cnpj,
    validar_cnpj,
)

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b")
OLLAMA_TIMEOUT = float(os.getenv("OLLAMA_TIMEOUT", "120"))

# Instância única mantida em memória para evitar recarregar modelos a cada requisição
_ocr_engine = None


def get_ocr_engine() -> PaddleOCR:
    global _ocr_engine
    if _ocr_engine is None:
        _ocr_engine = PaddleOCR(
            use_angle_cls=True,
            lang="pt",
            use_gpu=False,
            enable_mkldnn=False,
            show_log=False,
        )
    return _ocr_engine


def extrair_texto_ocr(imagens: List[np.ndarray]) -> Tuple[str, List[Tuple[str, float]]]:
    engine = get_ocr_engine()
    linhas_com_score: List[Tuple[str, float]] = []

    for idx, img in enumerate(imagens):
        resultado = engine.ocr(img, cls=True)
        if not resultado or not resultado[0]:
            continue

        # Ordena de cima para baixo (coordenada Y) e da esquerda para direita (X)
        blocos = sorted(resultado[0], key=lambda b: (round(b[0][0][1] / 15), b[0][0][0]))
        for bloco in blocos:
            texto = str(bloco[1][0]).strip()
            conf = float(bloco[1][1])
            if texto:
                linhas_com_score.append((texto, conf))

    texto_completo = "\n".join(t for t, _ in linhas_com_score)
    return texto_completo, linhas_com_score


async def estruturar_com_ollama(texto_ocr: str) -> NotaLLM:
    prompt = f"""Você é um extrator de dados de notas fiscais brasileiras (NF-e, NFC-e, NFS-e e cupons).
Analise o texto extraído via OCR abaixo e retorne APENAS um JSON válido seguindo exatamente o schema fornecido.
Regras:
- Extraia o nome do fornecedor (razão social ou nome fantasia) e o CNPJ do fornecedor (emitente).
- Extraia cada produto/item comprado com descricao, quantidade (número), unidade (ex: un, kg, pct, cx, l), preco_unitario e preco_total.
- Converta valores monetários brasileiros (ex: 1.234,56) para número decimal com ponto (1234.56).
- Se algum campo não existir no texto, use null (ou "un" para unidade).
- Não invente itens que não estejam no texto.

TEXTO OCR DA NOTA:
---
{texto_ocr}
---
"""

    payload = {
        "model": OLLAMA_MODEL,
        "messages": [
            {"role": "system", "content": "Responda exclusivamente em JSON válido conforme o schema."},
            {"role": "user", "content": prompt},
        ],
        "format": NotaLLM.model_json_schema(),
        "stream": False,
        "options": {
            "temperature": 0.0,
            "num_ctx": 4096,
        },
    }

    async with httpx.AsyncClient(timeout=OLLAMA_TIMEOUT) as client:
        resp = await client.post(f"{OLLAMA_URL}/api/chat", json=payload)
        resp.raise_for_status()
        conteudo = resp.json()["message"]["content"]

    dados = json.loads(conteudo)
    return NotaLLM.model_validate(dados)


async def processar_nota_fiscal(conteudo_bytes: bytes, filename: str, content_type: str = "") -> NotaFiscalOutput:
    imagens = carregar_paginas(conteudo_bytes, filename, content_type)
    if not imagens:
        raise ValueError("Nenhuma página ou imagem válida encontrada no arquivo.")

    texto_ocr, linhas_ocr = extrair_texto_ocr(imagens)
    if not texto_ocr.strip():
        raise ValueError("Não foi possível extrair texto da imagem enviada.")

    confianca_ocr_media = (
        sum(c for _, c in linhas_ocr) / len(linhas_ocr) if linhas_ocr else 0.0
    )

    nota_llm = await estruturar_com_ollama(texto_ocr)

    # Validação de CNPJ (tenta também fallback via regex no texto OCR se o LLM não capturar)
    cnpj_bruto = nota_llm.fornecedor_cnpj
    if not cnpj_bruto:
        match_cnpj = re.search(r"\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}", texto_ocr)
        if match_cnpj:
            cnpj_bruto = match_cnpj.group(0)

    cnpj_formatado = formatar_cnpj(cnpj_bruto)
    cnpj_valido = validar_cnpj(cnpj_formatado)

    # Monta e valida cada item
    itens_output: List[ItemOutput] = []
    itens_ok = 0
    soma_itens = 0.0

    for item in nota_llm.itens:
        qtd = float(item.quantidade) if item.quantidade and item.quantidade > 0 else 1.0
        preco_unit = float(item.preco_unitario) if item.preco_unitario and item.preco_unitario >= 0 else 0.0
        preco_tot = (
            float(item.preco_total)
            if item.preco_total is not None and item.preco_total >= 0
            else round(qtd * preco_unit, 2)
        )

        # Se veio preço total mas não veio unitário, deriva o unitário
        if preco_unit == 0.0 and preco_tot > 0.0 and qtd > 0:
            preco_unit = round(preco_tot / qtd, 2)

        calculo_ok = abs((qtd * preco_unit) - preco_tot) <= 0.05
        if calculo_ok:
            itens_ok += 1

        soma_itens += preco_tot
        conf_item = buscar_confianca_texto(item.descricao, linhas_ocr, confianca_ocr_media)

        itens_output.append(
            ItemOutput(
                descricao=item.descricao.strip(),
                quantidade=qtd,
                unidade=(item.unidade or "un").strip().lower(),
                preco_unitario=round(preco_unit, 2),
                preco_total=round(preco_tot, 2),
                confianca=conf_item,
                calculo_ok=calculo_ok,
            )
        )

    valor_total = nota_llm.valor_total if nota_llm.valor_total is not None else round(soma_itens, 2)
    validacao_matematica_ok = (
        len(itens_output) > 0 and abs(soma_itens - valor_total) <= max(0.10, valor_total * 0.01)
    )
    proporcao_itens_ok = (itens_ok / len(itens_output)) if itens_output else 0.0

    acuracia_geral = calcular_acuracia_geral(
        confianca_ocr_media=confianca_ocr_media,
        cnpj_valido=cnpj_valido,
        validacao_matematica_ok=validacao_matematica_ok,
        proporcao_itens_ok=proporcao_itens_ok,
    )

    return NotaFiscalOutput(
        acuracia_geral=acuracia_geral,
        confianca_ocr_media=round(confianca_ocr_media, 4),
        validacao_matematica_ok=validacao_matematica_ok,
        fornecedor=FornecedorOutput(
            nome=CampoTexto(
                valor=nota_llm.fornecedor_nome,
                confianca=buscar_confianca_texto(nota_llm.fornecedor_nome, linhas_ocr, confianca_ocr_media),
            ),
            cnpj=CampoCnpj(
                valor=cnpj_formatado,
                confianca=buscar_confianca_texto(cnpj_formatado, linhas_ocr, confianca_ocr_media),
                valido=cnpj_valido,
            ),
        ),
        data_emissao=CampoTexto(
            valor=nota_llm.data_emissao,
            confianca=buscar_confianca_texto(nota_llm.data_emissao, linhas_ocr, confianca_ocr_media),
        ),
        valor_total=CampoNumero(
            valor=round(valor_total, 2),
            confianca=round(confianca_ocr_media, 4),
        ),
        itens=itens_output,
    )
