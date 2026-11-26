from typing import List, Optional
from pydantic import BaseModel, Field


# --- Schemas internos usados para forçar saída estruturada (JSON) no Ollama ---

class ItemLLM(BaseModel):
    descricao: str = Field(..., description="Nome ou descrição do produto comprado")
    quantidade: float = Field(1.0, description="Quantidade comprada (número)")
    unidade: str = Field("un", description="Unidade de medida (un, kg, cx, pct, l, etc.)")
    preco_unitario: float = Field(0.0, description="Preço unitário do item em reais")
    preco_total: Optional[float] = Field(None, description="Preço total da linha do item")


class NotaLLM(BaseModel):
    fornecedor_nome: Optional[str] = Field(None, description="Razão social ou nome fantasia do fornecedor")
    fornecedor_cnpj: Optional[str] = Field(None, description="CNPJ do fornecedor")
    data_emissao: Optional[str] = Field(None, description="Data de emissão no formato YYYY-MM-DD")
    valor_total: Optional[float] = Field(None, description="Valor total da nota fiscal")
    itens: List[ItemLLM] = Field(default_factory=list, description="Lista de produtos/itens da nota")


# --- Schemas de resposta da API FastAPI ---

class CampoTexto(BaseModel):
    valor: Optional[str] = None
    confianca: float = 0.0


class CampoCnpj(BaseModel):
    valor: Optional[str] = None
    confianca: float = 0.0
    valido: bool = False


class CampoNumero(BaseModel):
    valor: Optional[float] = None
    confianca: float = 0.0


class FornecedorOutput(BaseModel):
    nome: CampoTexto
    cnpj: CampoCnpj


class ItemOutput(BaseModel):
    descricao: str
    quantidade: float
    unidade: str
    preco_unitario: float
    preco_total: float
    confianca: float
    calculo_ok: bool


class NotaFiscalOutput(BaseModel):
    acuracia_geral: float
    confianca_ocr_media: float
    validacao_matematica_ok: bool
    fornecedor: FornecedorOutput
    data_emissao: CampoTexto
    valor_total: CampoNumero
    itens: List[ItemOutput]
