# Harness Engineering — Estado da Fase 03D

## Estado atual

- `controlsul-ai-toolkit` está em `v1.1.0`, commit `b9ab22b52948daf36d95e78d184d558eedc29006` (local, sem push). O commit de conteúdo é `ad7ac19c5df687c94cc9a29b40ca5cd0671de102`; o commit seguinte corrige a mensagem de sincronização. O tag local `v1.1.0` aponta para o HEAD final.
- O ERP sincroniza três Skills próprias e cinco externas via lock schema 2. Os arquivos foram verificados por SHA-256 e o comando `check` passou.
- O sincronizador torna Skills externas opt-in e suporta locks antigos schema 1 sem descartar a seleção anterior.
- Nenhuma funcionalidade, banco de dados, configuração de produção ou repositório NightOwl foi alterado.

## Skills externas adotadas

| Skill | Origem pinada | Licença | Decisão |
|---|---|---|---|
| `gsap-core` | `greensock/gsap-skills`, `aed9cfd3277740755f6bfc1155c7aa645403b760` | MIT, GreenSock | Instalada; cobre tweens, easing, matchMedia e reduced motion. |
| `gsap-timeline` | Mesmo repositório e commit; `skills/gsap-timeline` | MIT, GreenSock | Instalada; sequenciamento, complementar a motion-design. |
| `gsap-plugins` | Mesmo repositório e commit; `skills/gsap-plugins` | MIT, GreenSock | Instalada; uso e registro de plugins oficiais. |
| `gsap-performance` | Mesmo repositório e commit; `skills/gsap-performance` | MIT, GreenSock | Instalada; otimização específica de GSAP. |
| `fixing-motion-performance` | `ibelick/skills`, `aa3806d9817883d1c9d7a0a31d14d22d2da06571` | MIT, Julien Thibeaut | Instalada; critérios para jank, layout thrashing, pintura e blur. |

As versões copiadas são exatamente os arquivos `SKILL.md` e `LICENSE` provenientes dos commits registrados. Foram inspecionadas e não contêm scripts executáveis nem dependências de instalação. O catálogo e manifesto do Toolkit fixam procedência e hashes. A Skill de performance de Ibelick é mais prescritiva, então permanece complementar: use-a para diagnóstico concreto de performance; `motion-review` continua responsável pela revisão ampla de movimento.

`ibelick/ui-skills` foi verificado e não contém mais o caminho da Skill solicitada; a origem atual do autor é `ibelick/skills`. A seleção da Skill foi feita nesse repositório canônico, com commit explícito.

## Recursos avaliados e não instalados

- Emil Kowalski `animate` e `choreograph`: não instalados; avaliados no commit `f2a50de0df80919bea4a498af1c7d2b38bce5ebf` (`emilkowalski/skills`). Sobreposição alta com `motion-design`, `motion-engineering` e GSAP; regras rígidas de timing/easing e respostas de skill poderiam competir com o perfil local e instruções já existentes.
- Impeccable (`pbakaus/impeccable`, commit `2c8eadfe116fd49e53ac8bc7e0b90495758335e5`, Apache-2.0): não instalado. O conjunto é amplo, com workflows e runtime próprios, sobrepondo `controlsul-design-system` e `motion-review`; adicionaria superfície de comandos e regras não necessária nesta adoção.
- `ibelick/ui-skills` foi verificado no commit `c15ee7ffda94afbfc91859487d9a2819d19da111`; não contém a pasta solicitada. A versão atual da Skill no repositório do autor foi verificada em `ibelick/skills` no commit `aa3806d9817883d1c9d7a0a31d14d22d2da06571` e instalada a partir daí.
- Licenças inspecionadas: os pacotes instalados GSAP e Ibelick são MIT e preservam os respectivos `LICENSE`. Impeccable informa Apache-2.0; os materiais de Emil também indicam MIT. Nada foi copiado desses dois últimos.

## MCPs e plugins

### Context7

Instalado pelo mecanismo oficial de plugins do Codex a partir de `upstash/context7`, commit `1a77754d9e40ecf82849bd55bd5917dc2116cf1c`; plugin `context7` versão `1.0.2`, marketplace `context7-marketplace`. Configuração ativa em `https://mcp.context7.com/mcp`, autenticação `ON_USE`. Estado observado: `Not logged in`; a consulta de documentação não pôde ser completada sem OAuth.

Intervenção pendente: autenticar Context7 por `codex mcp login context7`, concluir OAuth no navegador e iniciar uma sessão Codex nova; depois validar `resolve-library-id` e `query-docs` para GSAP ou Django. Não foi solicitado nem armazenado token manualmente.

### Chrome DevTools MCP

Configurado no ambiente Codex como `chrome-devtools`, pacote npm pinado `chrome-devtools-mcp@1.15.0`, iniciado por `~/.codex/bin/chrome-devtools-mcp.cmd` via pnpm bundled. Flags: `--headless --isolated --usageStatistics=false`; a documentação confirma perfil temporário efêmero.

A ferramenta MCP `list_pages` respondeu e revelou apenas `about:blank`. Uma chamada de navegação para fixture HTTP local sintética foi barrada por exigir aprovação, mas a política local do CLI está `never`; logo, não foi possível validar screenshot, trace ou interação. Nenhum perfil pessoal/produção foi acessado. Para concluir, iniciar uma sessão em que as aprovações de ferramentas MCP permitam chamadas explícitas, mantendo `--headless --isolated`.

O runtime pnpm bundled funcionou; `npm`/`npx` continuam ausentes do PATH. Não foi necessário instalar Node ou npm globalmente.

## Validação realizada

- `quick_validate.py`: oito Skills (3 próprias + 5 externas) válidas. No Windows foi usado venv temporário com PyYAML `6.0.3` e `PYTHONUTF8=1`, necessário porque o validador oficial usa encoding padrão CP-1252 ao ler markdown UTF-8.
- Toolkit: `sync_skills.py verify` passou para 3 Skills próprias e 5 externas.
- Toolkit: quatro testes unitários passaram, incluindo seleção externa opt-in, hash/lock separado, detecção de drift e upgrade de lock schema 1.
- Consumer ERP: `sync` e `check` passaram contra o commit final v1.1.0; catálogo local do Codex descobriu as Skills no diretório do projeto.
- Chrome DevTools: descoberta MCP e `list_pages` passaram; navegação/performance trace bloqueados por política de aprovação (`never`), conforme acima.
- Context7: instalação/descoberta passaram; consulta técnica pendente de autenticação.

## Distribuição seletiva e NightOwl

O ERP registra external Skills separadamente no lock e explicitamente seleciona as cinco pertinentes. Por padrão, novos consumidores recebem apenas Skills próprias. NightOwl não foi alterado e não deve adicionar `--external-skills` sem inspeção de stack. As Skills foram instaladas no escopo do projeto ERP; as cópias globais idênticas inicialmente usadas para validar a instalação foram removidas após conferência de SHA-256.

## Próximos passos

1. Completar OAuth Context7 e provar uma consulta curta de documentação.
2. Revalidar Chrome DevTools em uma sessão com aprovação habilitada e dados locais fictícios; capturar screenshot e um trace curto.
3. Manter a seleção das external Skills por consumidor e revisar pins/licenças somente em atualização explícita do Toolkit.
4. Não distribuir automaticamente Skills GSAP ao NightOwl; primeiro inspecionar a stack e adotar apenas o subconjunto pertinente.
