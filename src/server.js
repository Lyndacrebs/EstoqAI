// Fuso das datas gravadas (auditoria, saídas, notas). Pode ser trocado no .env com TZ
process.env.TZ = process.env.TZ || 'America/Sao_Paulo';

const app = require('./app');
const db = require('./database/db');

const PORT = process.env.PORT || 3001;

// Só atende depois que as tabelas do banco estiverem prontas
db.pronto.then(() => {
  app.listen(PORT, () => {
    console.log(`Servidor EstoqAI rodando na porta ${PORT}`);
  });
});
