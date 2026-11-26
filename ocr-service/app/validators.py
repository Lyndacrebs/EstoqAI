import re
from typing import List, Optional, Tuple


def limpar_digitos(texto: Optional[str]) -> str:
    return re.sub(r"\D", "", texto or "")


def formatar_cnpj(cnpj_bruto: Optional[str]) -> Optional[str]:
    digitos = limpar_digitos(cnpj_bruto)
    if len(digitos) != 14:
        return None
    return f"{digitos[:2]}.{digitos[2:5]}.{digitos[5:8]}/{digitos[8:12]}-{digitos[12:]}"


def validar_cnpj(cnpj_bruto: Optional[str]) -> bool:
    """Valida dígito verificador do CNPJ (algoritmo módulo 11)."""
    digitos = limpar_digitos(cnpj_bruto)
    if len(digitos) != 14 or len(set(digitos)) == 1:
        return False

    def calc_dv(base: str, pesos: List[int]) -> int:
        soma = sum(int(d) * p for d, p in zip(base, pesos))
        resto = soma % 11
        return 0 if resto < 2 else 11 - resto

    pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

    dv1 = calc_dv(digitos[:12], pesos1)
    dv2 = calc_dv(digitos[:13], pesos2)
    return digitos[-2:] == f"{dv1}{dv2}"


def buscar_confianca_texto(alvo: Optional[str], linhas_ocr: List[Tuple[str, float]], padrao: float) -> float:
    """
    Estima a confiança visual (OCR) de um campo buscando correspondência nas linhas lidas pelo PaddleOCR.
    """
    if not alvo or not linhas_ocr:
        return round(padrao, 4)

    alvo_norm = re.sub(r"[^a-z0-9]", "", alvo.lower())
    if not alvo_norm:
        return round(padrao, 4)

    scores = []
    for texto_linha, conf in linhas_ocr:
        linha_norm = re.sub(r"[^a-z0-9]", "", texto_linha.lower())
        if alvo_norm in linha_norm or (len(linha_norm) >= 4 and linha_norm in alvo_norm):
            scores.append(conf)

    if scores:
        return round(sum(scores) / len(scores), 4)
    return round(padrao, 4)


def calcular_acuracia_geral(
    confianca_ocr_media: float,
    cnpj_valido: bool,
    validacao_matematica_ok: bool,
    proporcao_itens_ok: float,
) -> float:
    """
    Combina confiança visual do PaddleOCR (60%) com validação lógica/matemática (40%).
    """
    score_logico = 0.0
    score_logico += 0.35 if cnpj_valido else 0.0
    score_logico += 0.35 if validacao_matematica_ok else 0.0
    score_logico += 0.30 * max(0.0, min(1.0, proporcao_itens_ok))

    final = (0.60 * confianca_ocr_media) + (0.40 * score_logico)
    return round(max(0.0, min(1.0, final)), 4)
