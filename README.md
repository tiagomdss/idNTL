# ID NTL

Portal de identidade corporativa, Nuxt em modo de compatibilidade 4. Diretório central e foto de perfil integrada ao Univention Directory Manager (UDM).

## Instalação e configuração

Use Node.js 22 LTS ou superior. Instale com `npm ci`; execute `npm run build` e inicie com `node .output/server/index.mjs`. Não use `nuxt generate` para implantação: o Id NTL depende de APIs privadas do servidor. Configure os segredos como **variáveis do processo servidor**, não em código, frontend ou Git. Veja `.env.example` para os nomes.

- [Segurança, LDAP e controle administrativo](docs/seguranca-id.md): origem HTTPS exata, LDAPS, CA interna, conta técnica e lista explícita dos UIDs autorizados. Sem lista, ninguém recebe função administrativa; grupo opcional é uma exigência adicional.
- [Foto de perfil pelo UDM](docs/foto-udm.md): endpoint HTTPS, conta técnica exclusiva e ACL de leitura/alteração de foto. A foto é validada, redimensionada, reencodada sem metadados e persistida no diretório; não fica gravada localmente.
- O usuário comum só vê sua identidade e foto. Listagens, informações funcionais, grupos e operações de administração exigem sessão de administrador verificada no servidor.
- O pacote da versão anterior foi consolidado nesta árvore; não duplique a instalação com arquivos zip legados. Se credenciais antigas já foram reais, revogue/rotacione e remova cópias locais antigas. O histórico público existente não foi reescrito.

## Testes isolados

```sh
npm ci
npm run build
node --test tests/security.integration.mjs tests/udm-photo.test.mjs
```

Os testes usam servidores locais simulados, contas descartáveis e imagens sintéticas. Para regressão visual rode `tests/ui/directory.py` com Python Playwright, Chromium de teste e `IDNTL_TEST_URL` apontando para o servidor Nuxt local; o teste intercepta as APIs. A regressão `tests/ui/session_photo.py` verifica login, papel, upload e visualização de foto pela interface, com APIs interceptadas e dados fictícios. A autorização real é exercitada no teste de servidor LDAPS. Nenhum teste precisa da base corporativa.

## Antes de colocar no ar

1. Confirme a versão do servidor e as ACLs do LDAP e UDM; configure a origem real do acesso e TLS confiável.
2. Configure `IDNTL_ADMIN_UIDS` com os UIDs exatos dos administradores autorizados. Valide uma conta comum e a restrição de outro alvo.
3. Homologue o upload usando uma conta descartável em ambiente de teste: selecione foto, salve, recarregue e confira no UDM. Uma resposta da aplicação não confirma, por si só, ACLs de produção.
4. Ajuste o limite de requisição no proxy para permitir foto de até 5 MiB e aplique limitação de login também no ingress. Sessões ficam em memória do processo e expiram em 30 min; não implante múltiplas réplicas sem desenhar armazenamento compartilhado.
5. As dependências LDAP legadas ainda precisam de uma migração planejada e verificada contra a versão UCS usada pela empresa. Não desative a validação TLS como atalho.
