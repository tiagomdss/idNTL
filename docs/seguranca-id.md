# ID NTL: autenticação e autorização

O site exige login no diretório. Não usa uma lista de nomes exibidos na interface, dados enviados pelo navegador, cabeçalhos de proxy para afirmar identidade, nem uma conta de serviço como identidade do visitante.

## Antes do deploy

- **Se a credencial LDAP publicada anteriormente foi real, troque-a no diretório** e atualize os segredos do ambiente. Removê-la desta árvore não apaga versões antigas, ZIPs, clones, imagens ou cópias de terceiros. Não inclua valores reais em commits, testes, prints ou tickets.
- Defina os valores abaixo somente no **processo servidor**, fora de `NUXT_PUBLIC_*` e fora de arquivos publicados. Use contas técnicas de privilégio mínimo; autorização da aplicação e ACLs do LDAP/UDM são controles diferentes.
- `IDNTL_PUBLIC_ORIGIN`: origem HTTPS exata vista pelo navegador, sem barra no final (exemplo fictício: `https://id.example.invalid`). Termine TLS no proxy e use HTTPS até o cliente; não aceite texto claro na internet.
- `LDAP_URL`: endpoint **ldaps://** do diretório. `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD`, `LDAP_BASE_DN` e `LDAP_USERS_DN` são obrigatórios. A conta de serviço deve conseguir buscar o UID, nome, atributos de bloqueio, `entryUUID` e, se aplicável, consultar a associação ao grupo; conceda escrita somente nas subárvores e atributos necessários. Para CA interna configure `NODE_EXTRA_CA_CERTS` com o caminho do certificado público da CA confiável antes de iniciar o Node. Não desative a validação TLS.
- `IDNTL_ADMIN_UIDS`: **os dois UIDs canônicos confirmados no LDAP**, separados por vírgula. Não use nomes de exibição ou um valor informado pelo cliente. Ausente ou vazio: ninguém é administrador. A associação sozinha a um grupo amplo não promove outros usuários.
- Opcionalmente defina `IDNTL_ADMIN_GROUP_DN` com o DN exato de um grupo administrativo dedicado. Quando definido, o usuário precisa **estar na lista e ser membro direto do grupo** (memberUid, member ou uniqueMember). Associações aninhadas não são expandidas.
- A foto usa configuração própria do UDM. Não confunda permissão de gravar a foto pelo UDM com permissão de administrar usuários pelo LDAP.

## Fluxo

1. `POST /api/auth/login` recebe JSON com `uid` e `password`. Busca única do UID de pessoa no escopo correto; depois, **bind separado com DN localizado + senha do usuário**, sob TLS. Senha vazia, conta bloqueada, falha de bind ou resultado ambíguo não criam sessão. Há um limite local de tentativas por conexão de origem e global; em instalações com proxy, adote também um limite de login no ingress. Não confiamos em X-Forwarded-For arbitrário.
2. Cookie opaco e aleatório, `HttpOnly`, `SameSite=Strict`, `Secure` e prefixo `__Host-` em HTTPS, expiração absoluta de 30 minutos. Reautenticar renova o identificador; sair o invalida no servidor. Não há senha na sessão ou no navegador após a autenticação além do campo temporário de entrada.
3. `GET /api/auth/me` retorna apenas `{ user: { uid, displayName, isAdmin } }` ou `{ user: null }`. Cada pedido com sessão reconsulta a identidade, o bloqueio, a lista nominal e a associação opcional no grupo. Falha no diretório não abre o acesso nem ativa uma base de simulação.
4. Listagens (incluindo CPF/dados funcionais), grupos, status interno e rotas de alteração de contas exigem admin. As únicas exceções para uma pessoa autenticada não administradora são a própria sessão e a foto do próprio UID. Usuários-alvo de alterações LDAP são buscados no servidor, não pelo DN informado pelo cliente. As respostas privadas não devem ser armazenadas no cache.
5. Operações de escrita e login/logout exigem o cabeçalho `Origin` igual à origem HTTPS configurada. A interface deve chamar a mesma origem. Clientes programáticos autorizados precisam enviar esse cabeçalho e a própria sessão.

**Processo único:** o armazenamento de sessões e os limites de login são locais ao processo Node. Reiniciar encerra as sessões. Antes de escalar horizontalmente, use uma solução compartilhada de sessão/rate limit ou valide um desenho de afinidade de instância, logout e limites globais. Nunca mantenha uma cópia de sessão em localStorage como substituto do controle do servidor.

## Testes sem contas ou base de produção

Execute `npm run build` e `node --test tests/security.integration.mjs` com Node compatível e OpenSSL no PATH. O teste inicia o bundle em loopback e cria um servidor LDAPS descartável, certificado e senhas aleatórias: valida rejeição de anônimo, bloqueio, papéis, origem, logout e indisponibilidade de diretório sem fazer mutações reais.

Para demonstração local, em `npm run dev`, pode-se definir `IDNTL_DEMO=true`, `IDNTL_PUBLIC_ORIGIN=http://127.0.0.1:3000`, `IDNTL_ADMIN_UIDS=demo.admin` e senhas temporárias distintas em `IDNTL_DEMO_ADMIN_PASSWORD` e `IDNTL_DEMO_USER_PASSWORD`. Use os logins sintéticos `demo.admin` e `demo.user`. Sem senha configurada, o login correspondente não é aceito. Esse modo nunca acessa um diretório real; mudanças de demonstração não persistem. O bundle de produção desativa a simulação independentemente de `IDNTL_DEMO`.
