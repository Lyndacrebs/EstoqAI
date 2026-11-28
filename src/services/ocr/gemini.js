// Segunda leitura da nota usando o Gemini (plano gratuito). Só é chamada quando o Tesseract não leu bem.
// Se a chave não existir, a API estiver fora ou o limite do dia acabar, devolve null e o sistema segue com o Tesseract.
const fs = require('fs/promises');
const sharp = require('sharp');
const { cnpjValido, fecharItens, formatarCnpj, lerNumero } = require('./extrator');

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODELO_PADRAO = 'gemini-2.5-flash';
const TEMPO_LIMITE_MS = 25000;

const PEDIDO = `Você lê fotos de notas fiscais brasileiras (DANFE, NF-e, NFC-e/cupom fiscal).
Devolva só os dados que estão impressos na foto. Se um dado não aparece ou não dá para ler, use null: nunca invente.
- fornecedor: razão social de quem EMITIU a nota (não o destinatário/cliente)
- cnpj: CNPJ do emitente, só dígitos (14)
- numero e serie: da nota
- itens: cada produto com descrição como está na nota, quantidade, unidade (UN, KG, CX, PCT...), valor unitário e valor total do item, em reais, como número (ponto decimal)`;

const ESQUEMA = {
  type: 'OBJECT',
  properties: {
    ehNotaFiscal: { type: 'BOOLEAN' },
    fornecedor: { type: 'STRING', nullable: true },
    cnpj: { type: 'STRING', nullable: true },
    numero: { type: 'INTEGER', nullable: true },
    serie: { type: 'INTEGER', nullable: true },
    itens: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          descricao: { type: 'STRING' },
          quantidade: { type: 'NUMBER', nullable: true },
          unidade: { type: 'STRING', nullable: true },
          valorUnitario: { type: 'NUMBER', nullable: true },
          valorTotal: { type: 'NUMBER', nullable: true }
        },
        required: ['descricao']
      }
    }
  },
  required: ['ehNotaFiscal', 'itens']
};

const ativo = () => process.env.GEMINI_ENABLED !== 'false' && !!process.env.GEMINI_API_KEY;

async function imagemParaEnvio(caminho) {
  // Reduz a foto: menos dados enviados e a leitura continua boa
  const buffer = await sharp(await fs.readFile(caminho)).rotate().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return buffer.toString('base64');
}

// Transforma a resposta do Gemini no mesmo formato que o extrator do Tesseract devolve
function converter(dados) {
  const avisos = ['Esta nota foi lida por IA. Confira os dados com a nota.'];
  const digitos = String(dados.cnpj ?? '').replace(/\D/g, '');
  let cnpj = null;
  if (digitos.length === 14) {
    cnpj = formatarCnpj(digitos);
    if (!cnpjValido(digitos)) avisos.push('O CNPJ foi lido, mas o dígito verificador não confere. Confira com a nota.');
  } else {
    avisos.push('CNPJ do fornecedor não foi encontrado. Digite o nome e o CNPJ.');
  }
  const fornecedor = String(dados.fornecedor ?? '').trim() || null;
  if (!fornecedor) avisos.push('Nome do fornecedor não foi encontrado. Digite o nome.');

  const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' ? lerNumero(v) : null);
  const brutos = (dados.itens || []).map((i) => ({
    descricaoOriginal: String(i.descricao ?? '').replace(/\s+/g, ' ').trim(),
    quantidadeLida: num(i.quantidade),
    unidadeLida: i.unidade ?? null,
    valorUnitario: num(i.valorUnitario),
    valorTotal: num(i.valorTotal),
    incompleto: num(i.valorUnitario) === null && num(i.valorTotal) === null
  }));
  const itens = fecharItens(brutos);
  if (!itens.length) avisos.push('Nenhum item foi encontrado na foto. Adicione os itens manualmente.');

  return {
    tipo: 'ia', fornecedor, cnpj, numero: dados.numero ?? null, serie: dados.serie ?? null,
    chaveAcesso: null, dataEmissao: null, itens, avisos
  };
}

// opcoes.fetch existe para os testes trocarem a chamada de rede
async function lerComGemini(caminho, opcoes = {}) {
  if (!ativo()) return null;
  const chamar = opcoes.fetch || fetch;
  const modelo = process.env.GEMINI_MODEL || MODELO_PADRAO;
  try {
    const corpo = {
      contents: [{ parts: [{ text: PEDIDO }, { inline_data: { mime_type: 'image/jpeg', data: await imagemParaEnvio(caminho) } }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: ESQUEMA }
    };
    const resposta = await chamar(`${URL_BASE}/${modelo}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS)
    });
    if (!resposta.ok) {
      // 429 = limite gratuito do dia/minuto acabou; os outros erros também não devem derrubar a leitura
      console.warn(`Gemini indisponível (HTTP ${resposta.status}). Usando só o Tesseract.`);
      return null;
    }
    const json = await resposta.json();
    const texto = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
    const dados = JSON.parse(texto);
    if (dados.ehNotaFiscal === false) return null;
    return converter(dados);
  } catch (erro) {
    console.warn('Falha ao usar o Gemini. Usando só o Tesseract:', erro.message);
    return null;
  }
}

module.exports = { lerComGemini, converter, ativo };
