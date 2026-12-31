# ComandaFácil Lite — protótipo 0.1

Protótipo web mobile-first para comandas compartilhadas entre dispositivos. Usa Node.js, Express, Socket.IO e SQLite local. Não utiliza Supabase nem Vercel.

## Requisitos
- Node.js 20 ou superior
- npm

## Executar localmente
```bash
npm install
npm start
```
Abra `http://localhost:3000` no computador. Para testar em outro celular na mesma rede Wi-Fi, abra `http://IP-LOCAL-DO-COMPUTADOR:3000`.

O banco `data.sqlite` é criado automaticamente na pasta do projeto. Faça backup desse arquivo para preservar os dados.

## O que já funciona
- Cadastro de produtos e categorias
- Abertura de comandas
- Inclusão de produtos nas comandas
- Ajuste de quantidades e remoção de itens
- Cálculo automático do total
- Fechamento com Pix, dinheiro ou cartão
- Histórico de comandas fechadas
- Atualização em tempo real entre navegadores conectados

## Limitações importantes do protótipo
- Não tem login/perfis de funcionários ainda.
- Não é adequado para exposição pública na internet sem autenticação, HTTPS, validação de permissões, backups e proteção contra abuso.
- O banco SQLite fica no disco do servidor; não coloque o mesmo arquivo em pasta sincronizada entre máquinas.
- Para uso simultâneo, todos os dispositivos devem acessar a mesma instância do servidor.
- O fechamento ainda não oferece divisão de conta, desconto ou estorno.

## Próxima etapa recomendada
Adicionar autenticação simples por funcionário, identificação de quem lançou cada item, proteção de rotas e testes de concorrência antes de publicar.
