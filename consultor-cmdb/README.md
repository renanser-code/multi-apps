# Consultor CMDB

Projeto independente do gerador Tanium. Abra `index.html` no navegador, informe os hostnames e clique em Consultar VMs. O primeiro acesso carrega a API ClaraHub; consultas seguintes utilizam o indice em memoria da aba.

## Comportamento

- Retorna hostname, IP, cliente, estado e sistema operacional.
- Nomes curtos usam correspondencia exata do hostname sem dominio. FQDNs exigem dominio exato.
- Exibe clientes distintos e multiplos IPs, sem escolher silenciosamente um cadastro.
- A preferencia por ligadas atua apenas entre registros do mesmo nome curto e cliente.
- Copia de IPs, copia dos resultados e CSV respeitam os filtros visiveis.
- Dados permanecem apenas na memoria da aba. Nao utiliza armazenamento local nem proxy externo.
- Erros de conexao invalidam a base anterior; a API tem timeout e tentativas limitadas.
- Importacao JSON local aceita o formato oficial de lista de registros com HostName, IP, Customer, SO e Status.
- A consulta depende de acesso autorizado a API, conectividade e CORS. Nao altera o CMDB nem executa patches.

## Testes

```sh
node --test consultor-cmdb/lookup.test.cjs consultor-cmdb/gmud.test.cjs
```

O icone server.svg e fornecido pelo projeto Lucide. Consulte LICENSE-lucide.txt.

Logo Claranet: copia do arquivo publicado em https://www.claranet.com/claranet-logo.svg, mantida localmente para nao depender de uma requisicao externa ao abrir o consultor. A marca pertence a Claranet.

Novas funcoes de interpretacao ou transformacao do corpo dos emails de GMUD exigem proposta e aprovacao do usuario antes de implementar. A inclusao do logo nao altera o processamento de emails.

## Conferir GMUD

Funcao aprovada pelo usuario em 03/12/2026. A aba Conferir GMUD extrai servidores, IPs e sistemas operacionais, elimina repeticoes identicas e compara com os dados do CMDB. IPs ou SOs conflitantes em repeticoes permanecem registrados como divergencias; nao sao sobrescritos.

O corpo do e-mail permanece intacto na aba e nao e enviado a API: somente a base CMDB e baixada para comparacao local. Nao ha geracao ou envio de comunicados. Copiar dados GMUD preserva os valores extraidos do texto; Copiar dados CMDB utiliza os registros da API. O CSV inclui colunas separadas para as duas fontes.

O filtro Priorizar ligadas pode suprimir registros desligados do mesmo hostname e cliente quando houver uma versao ligada; desative-o para examinar todos os registros. Um hostname associado a varios clientes continua ambiguo. Esta conferencia nao comprova a atualizacao de patches nem a atualidade do cadastro.

Para reabrir a versao anterior, use a copia local completa em backups/pre-conferencia-gmud-* ou a tag Git rollback/pre-consultor-gmud-20261203. Essa copia e um ponto de retorno, nao um rollback automatico do site.

## E-mail de conferencia

Apos conferir a GMUD, Gerar e-mail abre uma previa de conferencia do escopo filtrado, sem declarar inicio, encerramento ou sucesso de patches. Informe o nome completo da GMUD na previa. Ha copia de assunto, Cc, texto simples e texto formatado para colagem no Outlook. Nao existe envio automatico; o campo Cc deve ser copiado para os destinatarios pelo usuario.

E-mails da VISA usam somente resumo, sem hostnames/IPs. Os demais clientes mantem o detalhamento das duas fontes. O texto original recebido permanece intacto.

O email formatado utiliza apresentacao inspirada em manuais academicos ABNT: Times New Roman 12 pt, texto justificado, entrelinha 1,5 e recuo de 1,25 cm nos paragrafos corridos. Saudacao, resumo e assinatura nao recebem recuo; a tabela utiliza 10 pt, espaco simples e alinhamento a esquerda. Os estilos estao inline para acompanhar a copia formatada. Copiar texto nao transporta estilos; utilize Copiar formatado para preservar a tipografia no cliente de email. Nao se trata de certificacao de conformidade de um trabalho academico ou de uma norma especifica para email. Referencia: https://sddarquivos.webhostusp.sti.usp.br/Guias/Guia_TCC_convencional_FOB-USP.html
