# middlewares/

Funções que rodam antes do controller em várias rotas: autenticação, validação de dados de entrada e logs.

Também fica aqui o middleware de erro central, que padroniza as respostas de erro de toda a API.

Os cabeçalhos de segurança (CSP, `nosniff`, `X-Frame-Options`) saem do [seguranca.js](seguranca.js), em todas as respostas.
