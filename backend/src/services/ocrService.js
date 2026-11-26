// =====================================================================================
//  SERVIÇO DE LEITURA DA NOTA FISCAL (IA/OCR)
//
//  Integração HTTP com o microsserviço Python (ocr-service) rodando localmente.
//  Pipeline híbrido: OpenCV (pré-processamento) + PaddleOCR (texto + confiança) +
//  Ollama (estruturação JSON) + Validação lógica (CNPJ e somas).
//
//  ENTRADA
//    caminhoDaImagem : caminho do arquivo da foto já salvo no disco (JPG, PNG, WEBP ou PDF)
//    produtosAtivos  : lista dos produtos ativos já cadastrados (id, nome, palavrasChave...)
//
//  SAÍDA (obrigatória pelo notaFiscalController.js)
//    {
//      nomeSugerido: "Fornecedora Ltda — CNPJ 12.345.678/0001-90",
//      itens: [ { descricaoOriginal, quantidade, unidade, valorUnitario,
//                 produtoVinculado: { id, nome } | null } ],
//      acuracia: { ... } // metadados extras de confiança retornados pelo pipeline
//    }
// =====================================================================================
const fs = require('fs');
const path = require('path');
const { normalizarTexto } = require('../utils/textos');

const OCR_SERVICE_URL = (process.env.OCR_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const OCR_TIMEOUT_MS = Number(process.env.OCR_TIMEOUT_MS) || 120000;

const MIME_POR_EXTENSAO = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf'
};

// Vincula o item lido da nota a um produto ativo já cadastrado, usando nome e palavras-chave
function vincularProduto(descricao, produtosAtivos) {
  const texto = normalizarTexto(descricao);
  if (!texto) return null;

  const achado = produtosAtivos.find((p) => {
    const chaves = [...(p.palavrasChave || []), p.nome].filter(Boolean);
    return chaves.some((chave) => {
      const chaveNorm = normalizarTexto(chave);
      return chaveNorm.length >= 3 && texto.includes(chaveNorm);
    });
  });

  return achado ? { id: achado.id, nome: achado.nome } : null;
}

// Monta o nomeSugerido no padrão esperado pelo controller: "Fornecedor — CNPJ 00.000.000/0000-00"
function montarNomeSugerido(dados) {
  const nome = String(dados?.fornecedor?.nome?.valor || '').trim() || 'Fornecedor não identificado';
  const cnpj = String(dados?.fornecedor?.cnpj?.valor || '').trim();

  if (cnpj) {
    return `${nome} — CNPJ ${cnpj}`;
  }
  return nome;
}

// Garante que cada item respeita as validações do notaFiscalController.js:
// - quantidade: número inteiro > 0
// - unidade: string não vazia
// - valorUnitario: número >= 0
function normalizarItem(item, produtosAtivos) {
  const descricaoOriginal = String(item?.descricao || item?.descricaoOriginal || '').trim() || 'Item sem descrição';
  const qtdBruta = Number(item?.quantidade);
  const quantidade = Number.isFinite(qtdBruta) && qtdBruta > 0 ? Math.max(1, Math.round(qtdBruta)) : 1;
  const unidade = String(item?.unidade || '').trim().toLowerCase() || 'un';
  const valorBruto = Number(item?.preco_unitario ?? item?.valorUnitario);
  const valorUnitario = Number.isFinite(valorBruto) && valorBruto >= 0 ? Number(valorBruto.toFixed(2)) : 0;

  return {
    descricaoOriginal,
    quantidade,
    unidade,
    valorUnitario,
    produtoVinculado: vincularProduto(descricaoOriginal, produtosAtivos)
  };
}

async function lerNota(caminhoDaImagem, produtosAtivos = []) {
  if (!caminhoDaImagem || !fs.existsSync(caminhoDaImagem)) {
    throw new Error(`Arquivo da nota não encontrado em disco: ${caminhoDaImagem}`);
  }

  const ext = path.extname(caminhoDaImagem).toLowerCase();
  const mimeType = MIME_POR_EXTENSAO[ext] || 'application/octet-stream';
  const nomeArquivo = path.basename(caminhoDaImagem);
  const buffer = await fs.promises.readFile(caminhoDaImagem);

  const formData = new FormData();
  formData.append('arquivo', new Blob([buffer], { type: mimeType }), nomeArquivo);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OCR_TIMEOUT_MS);

  let resposta;
  try {
    resposta = await fetch(`${OCR_SERVICE_URL}/ler-nota`, {
      method: 'POST',
      body: formData,
      signal: controller.signal
    });
  } catch (erro) {
    if (erro.name === 'AbortError') {
      throw new Error(`Tempo limite excedido (${OCR_TIMEOUT_MS}ms) ao aguardar o serviço de OCR.`);
    }
    throw new Error(`Não foi possível conectar ao serviço de OCR em ${OCR_SERVICE_URL}: ${erro.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!resposta.ok) {
    const detalhe = await resposta.text().catch(() => '');
    throw new Error(`Serviço de OCR retornou HTTP ${resposta.status}: ${detalhe}`);
  }

  const dados = await resposta.json();

  if (!Array.isArray(dados?.itens) || dados.itens.length === 0) {
    throw new Error('O OCR não conseguiu identificar nenhum item na nota fiscal.');
  }

  const itens = dados.itens.map((item) => normalizarItem(item, produtosAtivos));

  return {
    nomeSugerido: montarNomeSugerido(dados),
    itens,
    acuracia: {
      geral: dados.acuracia_geral ?? null,
      validacaoMatematicaOk: Boolean(dados.validacao_matematica_ok),
      cnpjValido: Boolean(dados?.fornecedor?.cnpj?.valido)
    }
  };
}

module.exports = { lerNota };
