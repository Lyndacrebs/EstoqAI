// Leitura da nota fiscal. A rota POST /api/notas-fiscais/leitura só chama lerNota().
//
// Entrada: caminho da imagem (JPG, PNG ou WEBP) e produtosAtivos (formato da API).
// Saída: { nomeSugerido, dadosNota, itens: [{ descricaoOriginal, quantidade, unidade, valorUnitario, avisos, produtoVinculado }] }
// Se a leitura falhar, lança um Error e o controller responde "Não foi possível ler a nota. Tente outra foto."
const { lerFoto } = require('./ocr/leitura');
const { vincularProduto } = require('./ocr/vinculo');

async function lerNota(caminhoDaImagem, produtosAtivos, opcoes = {}) {
  if (/\.pdf$/i.test(caminhoDaImagem)) {
    throw new Error('Leitura de PDF ainda não é suportada. Envie uma foto da nota.');
  }
  const nota = await lerFoto(caminhoDaImagem, opcoes);

  // Nada útil na foto (borrada, escura, sem nota): é erro, não uma nota vazia
  if (!nota.itens.length && !nota.cnpj && !nota.fornecedor) {
    throw new Error('A foto não tem uma nota legível.');
  }

  const nome = nota.fornecedor || 'Fornecedor não identificado';
  return {
    nomeSugerido: nota.cnpj ? `${nome} — CNPJ ${nota.cnpj}` : nome,
    dadosNota: {
      tipo: nota.tipo, numero: nota.numero, serie: nota.serie,
      chaveAcesso: nota.chaveAcesso, dataEmissao: nota.dataEmissao, avisos: nota.avisos
    },
    itens: nota.itens.map((item) => ({
      descricaoOriginal: item.descricaoOriginal,
      quantidade: item.quantidade,
      unidade: item.unidade,
      valorUnitario: item.valorUnitario,
      avisos: item.avisos,
      produtoVinculado: vincularProduto(item.descricaoOriginal, produtosAtivos)
    }))
  };
}

module.exports = { lerNota };
