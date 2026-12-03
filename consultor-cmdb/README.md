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
node --test consultor-cmdb/lookup.test.cjs
```

O icone server.svg e fornecido pelo projeto Lucide. Consulte LICENSE-lucide.txt.
