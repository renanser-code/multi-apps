# Consultor CMDB

Projeto independente do gerador Tanium. Abra `index.html` no navegador, informe hostname, IPv4 ou o par por linha e clique em Consultar VMs. O primeiro acesso carrega a API ClaraHub; consultas seguintes utilizam o indice em memoria da aba.

## Comportamento

Quando o nome informado não existe, a consulta procura o IPv4 nas fontes disponíveis. Um endereço único com cadastro consistente corrige o hostname no resultado e no convite. A entrada original fica preservada. Se houver ambiguidade, confira o aviso e revise o rascunho.

- Retorna hostname, IP, cliente, estado e sistema operacional.
- Nomes curtos usam correspondencia exata do hostname sem dominio. FQDNs exigem dominio exato.
- O Excel servers-data.xlsx usado pelo Gerador Tanium é opcional. A consulta compara hostname e IPv4 nas fontes disponíveis. Sem inventário, a lista recebida continua disponível como entrada sem validação. Conflitos aparecem para revisão.
- Copia de IPs, copia dos resultados e CSV respeitam os filtros visiveis.
- Dados permanecem apenas na memoria da aba. Nao utiliza armazenamento local nem proxy externo.
- Erros de conexao invalidam a base anterior; a API tem timeout e tentativas limitadas.
- Importacao JSON local aceita o formato oficial de lista de registros com HostName, IP, Customer, SO e Status.
- O acesso à API depende de conectividade e CORS. Nao altera o CMDB nem executa patches.

## Testes

```sh
node --test consultor-cmdb/lookup.test.cjs consultor-cmdb/gmud.test.cjs
```

O icone server.svg e fornecido pelo projeto Lucide. Consulte LICENSE-lucide.txt.

Logo Claranet: copia do arquivo publicado em https://www.claranet.com/claranet-logo.svg, mantida localmente para nao depender de uma requisicao externa ao abrir o consultor. A marca pertence a Claranet.

Novas funcoes de interpretacao ou transformacao do corpo dos emails de GMUD exigem proposta e aprovacao do usuario antes de implementar. A inclusao do logo nao altera o processamento de emails.

## Conferir GMUD

Funcao aprovada pelo usuario em 03/12/2026. A aba Conferir GMUD extrai servidores, IPs e sistemas operacionais, elimina repeticoes identicas e compara com os dados do CMDB. IPs ou SOs conflitantes em repeticoes permanecem registrados como divergencias; nao sao sobrescritos.

O corpo do e-mail permanece intacto na aba e nao e enviado a API: somente a base CMDB e baixada para comparacao local. Não há envio automático. Copiar dados GMUD preserva os valores extraidos do texto; Copiar dados CMDB utiliza os registros da API. O CSV inclui colunas separadas para as duas fontes.

O JSON é uma verificação adicional opcional. Esta conferencia nao comprova a atualizacao de patches nem a atualidade do cadastro.

Para reabrir a versao anterior, use a copia local completa em backups/pre-conferencia-gmud-* ou a tag Git rollback/pre-consultor-gmud-20261203. Essa copia e um ponto de retorno, nao um rollback automatico do site.

## Corpo do e-mail

Cole o convite em Conferir GMUD e clique em Gerar e-mail. A cópia simples ou formatada contém o corpo da saudação até o último telefone dos contatos, sem cabeçalhos ou rodapé do Teams. Uma lista avulsa permanece uma lista.

A ferramenta corrige hostname, IP e SO confirmados em cada etapa e na lista completa. Linhas equivalentes da mesma etapa são consolidadas. Os avisos ficam fora do corpo. A geração funciona mesmo sem API ou planilha e preserva dados sem confirmação. Para VISA, a saída continua limitada ao resumo sem identificadores.

Use **Copiar formatado** para manter as colunas de hostname, IP, SO e observações alinhadas no Outlook. **Copiar texto** usa espaços para alinhar as colunas em fontes monoespaçadas.
