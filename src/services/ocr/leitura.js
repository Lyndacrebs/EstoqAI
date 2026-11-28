// Lê uma foto de nota: tenta algumas preparações da imagem e fica com a que rendeu mais dados.
// Na DANFE (folha A4) a leitura é refeita sem as linhas das tabelas, que atrapalham o OCR.
const { preparar, removerLinhas } = require('./imagem');
const { ler } = require('./leitor');
const { extrairNota } = require('./extrator');
const gemini = require('./gemini');

// Abaixo disso o Tesseract não leu bem e vale pedir uma segunda leitura ao Gemini
const PONTOS_MINIMOS = 9;

const MODOS = ['normal', 'local', 'contraste', 'binario'];
const TEMPO_MAXIMO_MS = 20000; // depois disso não tenta outra preparação da imagem

// Nota de 0 a 12 de quanto da nota foi entendido (usada para escolher a melhor tentativa)
function pontuar(nota) {
  let pontos = 0;
  if (nota.cnpj) pontos += 2;
  if (nota.fornecedor) pontos += 1;
  if (nota.numero) pontos += 1;
  if (nota.itens.length) pontos += 3;
  const limpos = nota.itens.filter((i) => !i.avisos.length).length;
  pontos += nota.itens.length ? 3 * (limpos / nota.itens.length) : 0;
  if (nota.cnpj && !nota.avisos.some((a) => /dígito verificador/.test(a))) pontos += 1;
  return pontos;
}

async function lerNotaDaImagem(imagem, modo) {
  const leitura = await ler(imagem, 'auto');
  let nota = extrairNota(leitura);
  nota.textoBruto = leitura.texto;
  if (nota.tipo === 'danfe') {
    const semLinhas = await removerLinhas(imagem);
    const segunda = extrairNota(await ler(semLinhas, 'auto'));
    if (pontuar(segunda) >= pontuar(nota)) {
      segunda.textoBruto = nota.textoBruto;
      nota = segunda;
    }
  }
  nota.pontos = pontuar(nota);
  nota.modo = modo;
  return nota;
}

async function lerComTesseract(caminho) {
  let melhor = null;
  let ultimoErro = null;
  const inicio = Date.now();
  for (const modo of MODOS) {
    if (melhor && Date.now() - inicio > TEMPO_MAXIMO_MS) break;
    try {
      const nota = await lerNotaDaImagem(await preparar(caminho, modo), modo);
      if (!melhor || nota.pontos > melhor.pontos) melhor = nota;
      if (nota.pontos >= 10.5) break;
    } catch (erro) {
      ultimoErro = erro;
    }
  }
  if (!melhor && ultimoErro) console.warn('Tesseract falhou:', ultimoErro.message);
  return melhor;
}

// Tesseract primeiro. Se a leitura ficou fraca, o Gemini lê de novo e vale o resultado que entendeu mais da nota.
async function lerFoto(caminho, opcoes = {}) {
  const tesseract = await lerComTesseract(caminho);
  if (tesseract && tesseract.pontos >= PONTOS_MINIMOS) return tesseract;

  const ia = await gemini.lerComGemini(caminho, opcoes);
  if (ia) {
    ia.pontos = pontuar(ia);
    ia.modo = 'gemini';
    if (!tesseract || ia.pontos >= tesseract.pontos) return ia;
  }
  if (!tesseract) throw new Error('Não foi possível ler a imagem.');
  return tesseract;
}

module.exports = { lerFoto, pontuar };
