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

## Convite revisado

Em Conferir GMUD, cole o convite original. Se desejar, importe a planilha. Confira o resultado da consulta à API e clique em Gerar e-mail. Os filtros visuais não reduzem o escopo do convite. O campo Nome completo da GMUD define o assunto. É possível copiar o texto simples ou formatado para o Outlook.

O rascunho fica disponível mesmo sem API ou Excel. Cadastros repetidos com o mesmo UUID e os mesmos dados de identificação, cliente, SO e estado são consolidados. Conflitos de identidade geram avisos. Revise os dados antes do envio. O texto de entrada permanece intacto. Revise também os avisos de SO e estado antes de compartilhar.

O convite mantém o cronograma, os contatos e os dados de acesso à reunião. Confira os destinatários antes de compartilhar. A mesma VM pode constar em etapas distintas. Na mesma etapa, linhas equivalentes são consolidadas e descrições conflitantes exigem revisão. Para VISA, continua valendo o resumo sem hostnames e IPs.
## Nome e número da GMUD

Cole o assunto com o convite ou informe o título no campo Nome completo da GMUD. O assunto e a abertura usam o título informado. Quando a entrada é apenas uma lista, a ferramenta prepara um cronograma padrão, sem transferir contatos, credenciais ou links de outras reuniões. Para manter equipes, instruções e dados da reunião, utilize o convite completo. A prévia mantém as observações e aplica correções de hostname, IP e sistema operacional com base no inventário. Endereços com mais de um cadastro ativo permanecem em revisão. Um cadastro ligado pode prevalecer sobre um clone descontinuado.
