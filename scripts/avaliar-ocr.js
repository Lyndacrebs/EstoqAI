// Mede a precisão da leitura nas fotos de tests/fixtures/notas (compara com esperado.json).
// Uso: npm run test:ocr   (demora alguns minutos; é lento por causa do OCR)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { lerFoto } = require('../src/services/ocr/leitura');
const { encerrar } = require('../src/services/ocr/leitor');
const { normalizarTexto } = require('../src/utils/textos');
const { palavras } = require('../src/services/ocr/vinculo');

const DIR = path.join(__dirname, '../tests/fixtures/notas');
const esperado = JSON.parse(fs.readFileSync(path.join(DIR, 'esperado.json'), 'utf8'));
const mesmoNome = (a, b) => {
  if (!b) return !a; // a nota não traz o dado: o certo é não inventar
  const x = palavras(a || ''), y = palavras(b || '');
  return y.length > 0 && y.filter((p) => x.includes(p)).length / y.length >= 0.7;
};

(async () => {
  const total = { cnpj: 0, nome: 0, numero: 0, itens: 0, itensCertos: 0, itensEsperados: 0, fotos: 0, ms: 0 };
  for (const [arquivo, e] of Object.entries(esperado)) {
    const t0 = Date.now();
    const n = await lerFoto(path.join(DIR, arquivo));
    total.ms += Date.now() - t0;
    total.fotos++;
    const cnpjOk = (n.cnpj || null) === (e.cnpj || null);
    const nomeOk = mesmoNome(n.fornecedor, e.fornecedor);
    const numOk = e.numero == null || Number(n.numero) === Number(e.numero);
    // item certo = descrição parecida e quantidade igual
    const certos = e.itens.filter((x) => n.itens.some((i) => normalizarTexto(i.descricaoOriginal).includes(normalizarTexto(x.d)) && i.quantidade === Math.round(x.q))).length;
    total.cnpj += cnpjOk; total.nome += nomeOk; total.numero += numOk;
    total.itensCertos += certos; total.itensEsperados += e.itens.length; total.itens += n.itens.length;
    console.log(`${arquivo.padEnd(12)} cnpj ${cnpjOk ? 'ok' : 'XX'}  nome ${nomeOk ? 'ok' : 'XX'}  número ${numOk ? 'ok' : 'XX'}  itens ${certos}/${e.itens.length} (lidos ${n.itens.length})  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
  console.log(`\nCNPJ ${total.cnpj}/${total.fotos} | fornecedor ${total.nome}/${total.fotos} | número ${total.numero}/${total.fotos} | itens ${total.itensCertos}/${total.itensEsperados} (lidos ${total.itens}) | média ${(total.ms / total.fotos / 1000).toFixed(1)}s por foto`);
  await encerrar();
})();
