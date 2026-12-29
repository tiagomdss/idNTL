# Foto de perfil pelo Univention Directory Manager

O ID NTL lê e altera a foto por **UDM HTTP REST**, módulo `users/user`, propriedade `jpegPhoto`. Não escreve esse atributo diretamente via LDAP, não consulta por nome de exibição e não usa SSH ou um DN recebido do navegador. É independente das escritas LDAP usadas por grupos e outros campos. O navegador nunca recebe o objeto UDM, o DN ou as credenciais.

## Configuração de implantação (somente servidor)

| Variável | Uso |
| --- | --- |
| `UDM_BASE_URL` | URL HTTPS da raiz da API UDM da instalação, geralmente terminando em `/univention/udm/`. Não é a URL do login/console. Não use credenciais, query nem fragmento na URL. |
| `UDM_USERNAME`, `UDM_PASSWORD` | Usuário técnico exclusivamente do servidor. Fornecer pelo cofre de segredos do ambiente; sem padrão no repositório. |
| `NODE_EXTRA_CA_CERTS` | Se houver uma CA corporativa privada, caminho para a cadeia de confiança PEM, montada antes de iniciar o Node. Não desative a verificação TLS. |

Conceder à conta técnica acesso à API UDM na instalação, pesquisa exata por `username`, leitura dos usuários no escopo necessário e escrita **somente de `jpegPhoto`** nos alvos previstos. A habilitação da API e as ACLs do diretório são requisitos distintos. Se a instalação remove a propriedade do resultado, modifica sua codificação ou suprime o ETag, verificar o OpenAPI e as ACLs nessa instalação. Não use uma conta de administrador de domínio só para um upload. O modo demonstração não acessa o UDM. Nenhum arquivo precisa ficar em disco.

## Fluxo

- GET e PUT em `/api/users/:uid/photo` exigem sessão válida; o usuário altera a própria foto e o administrador autorizado pode alterar a de outro usuário. O PUT também exige a proteção de origem da aplicação.
- PUT recebe bytes JPEG/PNG, até 5 MiB, imagem estática de até 20 MP. O servidor decodifica, corrige a orientação, remove metadados e reencoda como JPEG (máximo 512 × 512). Ajuste o limite de corpo do proxy para aceitar até 5 MiB nesse caminho.
- A API pesquisa via parâmetro `query[username]`, confirma uma única identidade e consulta seu DN codificado para obter o ETag. Envia PATCH condicional com **apenas** `properties.jpegPhoto` em Base64. Não sobrescreve o objeto inteiro. Só informa sucesso após nova leitura confirmar os bytes.
- Sem foto, GET devolve 204; com foto, apenas JPEG sem cache. Conflito de versão retorna 409; problemas de permissão da conta técnica ou confirmação de escrita não são convertidos em sucesso local. Se houver falha depois da alteração, releia o perfil antes de repetir.
- Para homologar: configure **UDM e LDAP de teste**, sem o modo demonstração, e uma conta descartável. Compare a foto antes, salve uma imagem sintética, feche e reabra a sessão; verifique a foto também no UDM. Recuse alterações de outro usuário por uma conta comum. Os testes automatizados usam uma API UDM simulada; não provam que uma implantação real tem ACL de escrita.

Referências da Univention: [HTTP REST, pesquisa, PATCH e ETag](https://docs.software-univention.de/nubus-customization/1.x/en/api/udm-rest.html), [propriedade jpegPhoto do módulo users/user](https://docs.software-univention.de/ucs-python-api/_modules/univention/udm/modules/users_user.html).
