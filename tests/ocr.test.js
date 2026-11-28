// Testes rápidos da leitura de notas (não rodam o OCR; usam textos como o Tesseract devolve).
// A medição nas fotos reais fica em: npm run test:ocr
const test = require('node:test');
const assert = require('node:assert');
const { itensDoDanfe, extrairNota, lerNumero, cnpjValido, chaveValida } = require('../src/services/ocr/extrator');
const { normalizarUnidade } = require('../src/services/ocr/unidades');
const { vincularProduto } = require('../src/services/ocr/vinculo');
const ocrService = require('../src/services/ocrService');
const path = require('path');
const sharp = require('sharp');
const os = require('os');

const produtos = [
  { id: 1, nome: 'Detergente Incolor 500ml', palavrasChave: [] },
  { id: 2, nome: 'Detergente Incolor 5L', palavrasChave: [] },
  { id: 3, nome: 'Lâmpada Fluorescente', palavrasChave: [] },
  { id: 4, nome: 'Papel Sulfite A4', palavrasChave: [] }
];

test('lerNumero entende o formato brasileiro', () => {
  assert.strictEqual(lerNumero('1.234,56'), 1234.56);
  assert.strictEqual(lerNumero('10,90'), 10.9);
  assert.strictEqual(lerNumero('abc'), null);
});

test('CNPJ: confere o dígito verificador', () => {
  assert.ok(cnpjValido('03821728000172'));
  assert.ok(!cnpjValido('03821728000173'));
});

test('chave de acesso: rejeita chave com dígito trocado', () => {
  assert.ok(!chaveValida('1'.repeat(44)));
});

test('unidades abreviadas viram a unidade padrão', () => {
  assert.strictEqual(normalizarUnidade('UN'), 'un');
  assert.strictEqual(normalizarUnidade('PCT'), 'pct');
  assert.strictEqual(normalizarUnidade('Kg'), 'kg');
  assert.strictEqual(normalizarUnidade('zzz'), null);
});

test('DANFE: lê código, descrição, unidade, quantidade e valor', () => {
  const linhas = [
    'DADOS DOS PRODUTOS / SERVIÇOS',
    'CÓDIGO DESCRIÇÃO NCM CFOP UN QUANT V.UNIT V.TOTAL',
    'A100 Lâmpada fluorescente 85393100 000 5.102 UN 5,00 10,00 50,00',
    'CÁLCULO DO ISSQN'
  ];
  const itens = itensDoDanfe(linhas);
  assert.strictEqual(itens.length, 1);
  assert.strictEqual(itens[0].quantidadeLida, 5);
  assert.strictEqual(itens[0].valorUnitario, 10);
});

test('cupom (NFC-e): lê itens e fornecedor', () => {
  const texto = [
    'SUA EMPRESA LTDA',
    'CNPJ: 03.821.728/0001-72',
    'DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRÔNICA',
    'CÓD DESCRIÇÃO QTD UN VL UNIT VL TOTAL',
    '001 TORNEIRA PLASTICA 2 UN 35,00 70,00',
    'VALOR TOTAL R$ 70,00'
  ];
  const nota = extrairNota({ texto: texto.join('\n'), linhas: texto.map((t) => ({ texto: t })), confianca: 90 });
  assert.strictEqual(nota.cnpj, '03.821.728/0001-72');
  assert.strictEqual(nota.itens.length, 1);
  assert.strictEqual(nota.itens[0].quantidade, 2);
});

test('vínculo: abreviação e erro de OCR ligam ao produto certo', () => {
  assert.strictEqual(vincularProduto('DET INCOLOR 500ML', produtos)?.id, 1);
  assert.strictEqual(vincularProduto('Lâmpada ferorescente', produtos)?.id, 3);
  assert.strictEqual(vincularProduto('PAPEL SULF A4 75G 500FL', produtos)?.id, 4);
});

test('vínculo: medida diferente não liga produtos diferentes', () => {
  assert.strictEqual(vincularProduto('DETERGENTE INCOLOR 5L', produtos)?.id, 2);
  assert.strictEqual(vincularProduto('DETERGENTE INCOLOR 20L', produtos), null);
});

test('vínculo: item desconhecido fica sem produto', () => {
  assert.strictEqual(vincularProduto('MANGUEIRA BORRACHA 10M', produtos), null);
});

test('foto sem nota legível dá erro (o controller responde 502)', async () => {
  delete process.env.GEMINI_API_KEY;
  const arquivo = path.join(os.tmpdir(), `branca-${process.pid}.png`);
  await sharp({ create: { width: 600, height: 400, channels: 3, background: '#888' } }).png().toFile(arquivo);
  await assert.rejects(() => ocrService.lerNota(arquivo, []), /legível/);
  require('fs').unlinkSync(arquivo);
});

// ---------- Gemini (a chamada de rede é simulada) ----------
const gemini = require('../src/services/ocr/gemini');
const FOTO = path.join(__dirname, 'fixtures/notas/nfce-4.jpg');
const respostaDoGemini = (obj, status = 200) => async () => ({
  ok: status === 200, status,
  json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] })
});

test('Gemini: sem chave não chama nada e devolve null', async () => {
  delete process.env.GEMINI_API_KEY;
  let chamou = false;
  assert.strictEqual(await gemini.lerComGemini(FOTO, { fetch: async () => { chamou = true; } }), null);
  assert.strictEqual(chamou, false);
});

test('Gemini: resposta vira o mesmo formato do Tesseract, com avisos', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  let enviado;
  const nota = await gemini.lerComGemini(FOTO, {
    fetch: async (url, opcoes) => { enviado = { url, opcoes }; return respostaDoGemini({
      ehNotaFiscal: true, fornecedor: 'Fornecedora Ltda', cnpj: '03821728000172', numero: 12, serie: 1,
      itens: [{ descricao: 'TORNEIRA PLASTICA', quantidade: 2, unidade: 'UN', valorUnitario: 35, valorTotal: 70 },
              { descricao: 'FARINHA', quantidade: 1.5, unidade: 'KG', valorUnitario: 10, valorTotal: 15 }]
    })(); }
  });
  assert.match(enviado.url, /generateContent$/);
  assert.strictEqual(enviado.opcoes.headers['x-goog-api-key'], 'chave-de-teste');
  assert.strictEqual(nota.cnpj, '03.821.728/0001-72');
  assert.strictEqual(nota.itens[0].unidade, 'un');
  assert.strictEqual(nota.itens[1].quantidade, 2, 'quantidade fracionada é arredondada');
  assert.ok(nota.itens[1].avisos.length, 'e o item recebe aviso');
  assert.ok(nota.avisos.some((a) => /IA/.test(a)));
});

test('Gemini: CNPJ com dígito errado gera aviso', async () => {
  const nota = gemini.converter({ fornecedor: 'X', cnpj: '03821728000173', itens: [{ descricao: 'ITEM', quantidade: 1, unidade: 'UN', valorUnitario: 1 }] });
  assert.ok(nota.avisos.some((a) => /dígito verificador/.test(a)));
});

test('Gemini: limite estourado (429), resposta quebrada e rede fora devolvem null sem lançar erro', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  assert.strictEqual(await gemini.lerComGemini(FOTO, { fetch: respostaDoGemini({}, 429) }), null);
  assert.strictEqual(await gemini.lerComGemini(FOTO, { fetch: async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'não é json' }] } }] }) }) }), null);
  assert.strictEqual(await gemini.lerComGemini(FOTO, { fetch: async () => { throw new Error('sem rede'); } }), null);
});

test('Gemini: foto que não é nota fiscal é descartada', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  assert.strictEqual(await gemini.lerComGemini(FOTO, { fetch: respostaDoGemini({ ehNotaFiscal: false, itens: [] }) }), null);
});

test('Gemini: foto ilegível para o Tesseract é lida pelo Gemini', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  const arquivo = path.join(os.tmpdir(), `cinza-${process.pid}.png`);
  await sharp({ create: { width: 600, height: 400, channels: 3, background: '#888' } }).png().toFile(arquivo);
  const r = await ocrService.lerNota(arquivo, [], { fetch: respostaDoGemini({
    ehNotaFiscal: true, fornecedor: 'Loja Teste', cnpj: '03821728000172',
    itens: [{ descricao: 'PARAFUSO', quantidade: 3, unidade: 'UN', valorUnitario: 2, valorTotal: 6 }]
  }) });
  assert.match(r.nomeSugerido, /Loja Teste — CNPJ 03\.821\.728\/0001-72/);
  assert.strictEqual(r.itens[0].quantidade, 3);
  require('fs').unlinkSync(arquivo);
  delete process.env.GEMINI_API_KEY;
});

test.after(async () => { await require('../src/services/ocr/leitor').encerrar(); });
