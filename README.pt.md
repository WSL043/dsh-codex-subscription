<p align="center"><img src="icon-subscription.webp" width="128" height="128" alt="Ícone da assinatura Codex do DSH"></p>

<div align="center">

# DSH Codex Subscription

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **Português**

**Use sua assinatura do ChatGPT / Codex diretamente no DeepSeek Harness**

Entre com o ChatGPT Plus / Pro para usar GPT-6 e outros modelos Codex, a cota, a pesquisa na web e a geração de imagens dentro do DSH. Não é necessária uma chave de API da OpenAI nem o Codex CLI.

[![CI](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml/badge.svg)](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/dsh-codex-subscription?logo=npm&label=npm)](https://www.npmjs.com/package/dsh-codex-subscription)
[![total npm downloads](https://img.shields.io/npm/dt/dsh-codex-subscription?logo=npm&label=total%20downloads)](https://www.npmjs.com/package/dsh-codex-subscription)
[![MITNC-1.0](https://img.shields.io/badge/license-MITNC--1.0-111111.svg)](LICENSE)
[![Star](https://img.shields.io/github/stars/WSL043/dsh-codex-subscription?style=flat&logo=github&label=Star)](https://github.com/WSL043/dsh-codex-subscription/stargazers)

[Destaques](#highlights) · [Instalação](#install) · [Imagens e esboços](#images-and-sketching) · [Controle remoto pelo celular](#phone-remote-control-beta) · [Todos os recursos](#all-features) · [Guia do usuário (em inglês)](docs/GUIDE.en.md) · [Solução de problemas (em inglês)](#troubleshooting) · [Agent](#agent-reference)

</div>

<p align="center"><img src="docs/assets/hero-en.webp" width="1100" alt="Sua assinatura, agora no DSH: a mascote garota-baleia e a interface de cota da conta de assinatura Codex"></p>

> [!NOTE]
> **Frequência de manutenção**: Como o mantenedor tem usado menos GPT / Codex no dia a dia, a manutenção rotineira e novos recursos serão menos frequentes (correções críticas e de compatibilidade continuam conforme necessário). Pull requests são bem-vindos.

## Novidades · v3.7.0

- Confira contagem, etapa, duração, uso e resultados na atividade ou cancele uma tarefa. Há indicadores no Better Sidebar. Total de tokens, última entrada e janela do modelo ficam separados. (#332 · @Glacierelk)
- Nas subtarefas, ative o adaptador compatível com DSH (baixado do npm em cache privado) e a preferência pelo Codex CLI global. Deixe o caminho vazio para detecção automática.
- A conexão direta experimental do Skydive no Windows vem desativada. O protocolo não documentado pode mudar. Peça ao Skydive para ler um número. Aprove uma vez e escolha a janela no editor. A OpenAI recebe a tarefa e a janela somente para leitura com a cota da conversa. Sem microfone, controle ou novas tentativas. Se necessário, use o DSH Web local. Pare quando quiser. (#333)

[Histórico de alterações](CHANGELOG.md#v370-pt) · [GitHub Release](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.0)

### OpenAI Sound

- Reproduza ou baixe o WAV no cartão de `codex_sound`. Expanda o nome para ver o caminho. Os registros da v3.6.8 funcionam se o arquivo permanecer no espaço de trabalho original. (#331)
- Em Conectores do ChatGPT, escolha Escrever após aprovação e peça “Gere 10 segundos de chuva suave com Sound”. Para música instrumental original, ambientes e efeitos (0,1–180 s), `codex_sound` retorna o caminho local do WAV. (#331)
- Usa a conta de inferência da conversa, independentemente do conector normal. Exige acesso ao Sound, gravação binária e permissão de escrita no espaço de trabalho. Consome cota sem reenvio automático ou troca para outro serviço pago.

<a id="highlights"></a>

## Destaques

| O que você quer fazer | O que o plugin oferece |
| --- | --- |
| **Conversar e pesquisar** | Entre com sua assinatura; escolha entre os modelos Codex, níveis de raciocínio e velocidade disponibilizados pela conta; use a pesquisa na web da assinatura. |
| **Gerenciar contas e cota** | Alterne entre contas, consulte a cota de períodos curtos e semanal, os créditos e as redefinições; veja o histórico de uso e alertas opcionais de cota no campo de mensagem. |
| **Criar e editar imagens** | Gere imagens, marque regiões para edição ou desenhe manualmente e com o agente em um quadro de esboço editável. [Exemplos →](#images-and-sketching) |
| **Continuar pelo celular** | Emparelhe o aplicativo móvel do ChatGPT para controlar o DSH deste computador. Os modelos DeepSeek e outros modelos do DSH também funcionam. [Beta, desativado por padrão →](#phone-remote-control-beta) |
| **Usar aplicativos conectados** | Permita que os modelos do DSH usem aplicativos conectados no ChatGPT, incluindo GitHub, Gmail, Drive e Calendar (desativado por padrão, com conta fixada opcional; a aprovação de escrita segue o modo escolhido e as permissões atuais da sessão do DSH). |

Os modelos e a cota dependem do que sua conta disponibiliza. [Lista completa de recursos →](#all-features)

<a id="prepare-dsh"></a>

## Preparar o DSH

Use uma [versão oficial do DSH](https://github.com/deepseek-ai/deepseek-harness/releases) compatível. As versões do plugin são testadas com os canais `latest` e `next` do DSH no npm. O intervalo de versões compatíveis consta em `engines.dsh` no [manifesto do pacote](package.json).

Consulte o [guia oficial do DSH](https://github.com/deepseek-ai/deepseek-harness#run) para ver os requisitos de Node.js da CLI e da versão web. O DSH Desktop inclui o ambiente de execução. O plugin requer uma conta do ChatGPT com acesso ao Codex.

<details>
<summary>Escolha uma distribuição do DSH</summary>

- **Recomendado: o aplicativo oficial para computador.** O DeepSeek agora oferece um [aplicativo DeepSeek Harness para computador](https://www.deepseek.com/harness/) (macOS em Apple Silicon e Windows de 64 bits; versão de prévia e código aberto). Não é necessário configurar o Node.js: instale o aplicativo e adicione este plugin pela página Plugins, conforme descrito abaixo. O aplicativo para computador, o aplicativo Web e o CLI compartilham um único sistema de plugins do DSH; a aceitação completa deste plugin é testada principalmente no aplicativo Web. Portanto, [abra uma issue](https://github.com/WSL043/dsh-codex-subscription/issues) se o aplicativo para computador apresentar problemas.
- Precisa de Linux ou prefere uma versão portátil da comunidade? Use o [DSH-Portable](https://github.com/WSL043/DSH-Portable), uma distribuição portátil para computador da comunidade, compatível com Windows, macOS e Linux.
- Prefere o caminho oficial? Siga o [guia de execução do DeepSeek Harness (em inglês)](https://github.com/deepseek-ai/deepseek-harness#run).

</details>

<a id="install"></a>

## Instalação

<a id="install-from-the-plugins-page-recommended"></a>

### Instalar pela página Plugins (recomendado)

1. No DSH, abra **Plugins → Adicionar plugin**.
2. Cole o nome deste pacote, com a versão, no campo **Nome ou endereço do pacote**:

   ```text
   dsh-codex-subscription@3.7.0
   ```

3. Clique em **Instalar** e aguarde a conclusão. Siga as instruções da página; salve seu trabalho antes de reiniciar, se solicitado.
4. Abra **Configurações → Codex**, entre no ChatGPT e selecione um modelo Codex na conversa.

<details>
<summary>Por que incluir a versão?</summary>

Por que a versão está incluída: a página de plugins do DSH só instala versões com pelo menos 24 horas, então o nome simples do pacote pode instalar uma versão mais antiga durante o primeiro dia após o lançamento, e essa versão pode não ser compatível com seu DSH. Com a versão especificada, você obtém exatamente esta versão; um dia após o lançamento, o nome simples `dsh-codex-subscription` também aponta para a versão estável mais recente. Outros números de versão estão na [página de lançamentos](https://github.com/WSL043/dsh-codex-subscription/releases).

</details>

<details>
<summary>Instalação pelo terminal (com um comando dsh existente)</summary>

```sh
dsh plugin --profile web add dsh-codex-subscription@3.7.0
```

Siga as instruções para reiniciar e entre em **Configurações → Codex**. Tanto a página Plugins quanto o terminal usam o gerenciamento de instalações do DSH.

</details>

<details>
<summary>Tarefas sem interface gráfica</summary>

Depois de entrar e selecionar um modelo Codex na versão Web, instale o mesmo plugin no perfil Headless:

```sh
dsh plugin --profile headless add dsh-codex-subscription@3.7.0
dsh --profile headless "Reply with only the word: ok"
```

</details>

<a id="interface-demo"></a>

## Demonstração da interface

Conecte sua conta do ChatGPT, escolha um modelo do Codex no DSH e acompanhe a franquia da assinatura nas configurações.

<details>
<summary>Fazer login e conferir a franquia</summary>

Em **Configurações → Codex → Início**, selecione **Login pelo navegador**. Depois do login, a mesma página mostra as contas salvas, a cota e os horários de redefinição.

<p align="center"><img src="docs/assets/interface-account-pt.png" width="705" alt="Login pelo navegador"></p>

</details>

<details>
<summary>Escolher um modelo do Codex e enviar uma mensagem</summary>

Depois do login, defina o modelo e o nível de raciocínio padrão em **Configurações → Codex → Modelos**. Use o seletor ao lado do campo de entrada para alterar o modelo da conversa atual.

<p align="center"><img src="docs/assets/interface-models-pt.png" width="705" alt="Modelos"></p>

</details>

<details>
<summary>O que há em cada aba das configurações?</summary>

| Aba das configurações | O que ela controla |
| --- | --- |
| **Início** | Login e contas, controle individual para cada recurso, cota da assinatura, exibição da cota e alertas |
| **Modelos** | Modelo padrão, nível de raciocínio padrão e lista de modelos, estilo das respostas, instruções personalizadas e resumo do raciocínio; o grupo avançado recolhido contém tamanho do contexto, novas tentativas, modo de conexão, compactação na nuvem e modelo de revisão |
| **Web e ferramentas** | Controle geral para outros modelos, fonte de pesquisa, leitura ordenada de páginas da web, conectores do ChatGPT, Skydive no Mac e Windows e subtarefas independentes oficiais do Codex |
| **Criar** | Geração de imagens, edição, @image no campo de mensagem, visualizador de imagens, quadro de esboço e desenho pelo agente |
| **Celular e mais** | Controle remoto pelo celular, chamadas de voz experimentais, cache local, diagnósticos de suporte |

A conversa por voz vem desativada por padrão. Ative-a em **Celular e mais** e, em seguida, inicie uma chamada pelo campo de mensagem (com encerramento natural por voz). No Linux, instalar as dependências GStreamer WebRTC e PulseAudio/PipeWire habilita chamadas diretas na janela nativa da área de trabalho; se uma janela nativa não oferecer suporte a WebRTC, o DSH oferecerá a opção de continuar a mesma conversa em um navegador. As amostras de voz continuam disponíveis, e sua assinatura existente é usada sem uma chave de API.

**Contexto adaptado ao modelo** segue o diretório de modelos da sua conta; atualizar preserva o rascunho não salvo. As configurações mostram a janela bruta; os limites de conversa reservam uma margem usando a porcentagem oficial (5% quando não especificada), e então o DSH gerencia as reservas de saída e a compactação. Não é necessário fazer subtrações manualmente. Os grupos de cota usam os valores fornecidos pelo backend, incluindo categorias separadas, como Spark.

Falhas na assinatura continuam visíveis: não há mudança silenciosa para outra opção paga.

</details>

<a id="images-and-sketching"></a>

## Imagens e esboços

Gere imagens com sua assinatura, visualize e baixe os originais ou marque uma região e adicione observações para continuar editando. A geração e a edição de imagens são controladas em **Configurações → Codex → Criar**.

<a id="sketch-board-beta"></a>

### Quadro de esboço (Beta)

O quadro de esboço e o desenho pelo agente estão em **Beta** e vêm desativados por padrão; ative-os na página Criar. Desenhe à mão usando o botão de esboço no campo de mensagem ou envie `@sketch` com um pedido para o agente desenhar.

O quadro oferece camadas, curvas nativas, pincéis, gradientes, desfoque, modos de mesclagem, recorte, desfazer/refazer e atalhos. Salve vários rascunhos e exporte PNGs ou rascunhos editáveis. Com uma referência, o Agent pode comparar imagens, medir cores e posições e desfazer ações. Os desenhos finalizados podem ser reproduzidos e gravados em vídeo.

<details>
<summary>Exemplo de desenho pelo Agent: garota-baleia</summary>

Os agentes desenharam estes exemplos no quadro de esboço usando traços nativos editáveis, sem chamar a geração de imagens. Os três usaram a mesma referência e a mesma configuração básica das ferramentas de desenho. Estas são execuções individuais com diferentes níveis de esforço e durações.

<p align="center"><b>Imagem de referência</b><br><img src="docs/assets/sketch-niang-reference.webp" width="320" alt="Imagem de referência original da garota-baleia"></p>

<table>
<tr><th width="50%">GPT-6.3-Astra</th><th width="50%">DeepSeek-V4.1-Flash-1214</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-6-3.png" width="320" alt="Desenho da garota-baleia feito por GPT-6.3-Astra no quadro de esboços"></td><td><img src="docs/assets/sketch-niang-deepseek-v4-1-flash-1214.png" width="320" alt="Desenho da garota-baleia feito por DeepSeek-V4.1-Flash-1214 no quadro de esboços"></td></tr>
<tr><td>Médio · 14 min 1 s<br>497 traços</td><td>Alto · 23 min 21 s<br>1.044 traços</td></tr>
</table>

<table>
<tr><th width="33%">GPT-6-Astra</th><th width="33%">GPT-6.1-Sol</th><th width="33%">DeepSeek Flash</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-compare.webp" width="280" alt="Desenho da garota-baleia feito por GPT-6-Astra no quadro de esboços"></td><td><img src="docs/assets/sketch-niang-sol-6-1.png" width="280" alt="Desenho da garota-baleia feito por GPT-6.1-Sol no quadro de esboços"></td><td><img src="docs/assets/sketch-niang-deepseek-flash.png" width="280" alt="Desenho da garota-baleia feito por DeepSeek Flash no quadro de esboços"></td></tr>
<tr><td>Médio · 20 min 57 s<br>686 traços</td><td>Alto · primeira rodada: 23 min<br>1.020 traços</td><td>Alto · 9 min 33 s<br>623 traços</td></tr>
</table>

Após uma interrupção na conexão, o desenho do 6.1 foi restaurado a partir do salvamento automático e das chamadas originais bem-sucedidas. Em seguida, o modelo conferiu a prévia e a salvou, sem adicionar nenhum desenho manual. Esta não foi uma execução bem-sucedida sem interrupções.

</details>

[Edição de imagens e armazenamento de rascunhos →](docs/GUIDE.en.md#image-generation-and-editing)

<a id="phone-remote-control-beta"></a>

## Controle remoto pelo celular (Beta)

Emparelhe a seção Codex do aplicativo móvel ChatGPT com o DSH no seu computador. Inicie ou continue conversas, use ferramentas e gerencie solicitações de aprovação pelo celular, com DeepSeek ou qualquer outro modelo do DSH.

**Desativado por padrão.** Ative em **Configurações → Codex → Celular e mais → Controle remoto pelo celular** e emparelhe por QR ou código manual. Seu computador precisa permanecer ligado, conectado à internet e com o DSH em execução.

Esta é uma camada de compatibilidade de terceiros que usa o serviço de conexão remota da OpenAI. Existe um controle remoto oficial do Codex, mas a compatibilidade do host DSH não é explicitamente garantida pela OpenAI e pode mudar com as atualizações do serviço. Você pode remover dispositivos emparelhados ou desativar o recurso a qualquer momento.

No computador, clique em **Mostrar código de pareamento**. Escaneie o QR ou digite o código manual no Codex do aplicativo ChatGPT. Selecione o computador pareado para enviar mensagens e imagens.

<details>
<summary>Operações compatíveis pelo celular</summary>

- acompanhar, iniciar, continuar, interromper e arquivar conversas; pesquisar conversas e palavras-chave dentro de uma conversa;
- trocar o modelo, o nível de raciocínio e a permissão (gravação no espaço de trabalho / acesso total);
- aprovações e perguntas aparecem no celular; se a conexão cair, elas aparecem novamente quando você o reabrir; caso contrário, voltam para o computador;
- as respostas aparecem à medida que são escritas; comandos, edições de arquivos com diferenças, a lista de tarefas, pesquisas na web, chamadas de conectores e imagens geradas usam as visualizações nativas do celular;
- enviar fotos, usar @ para pesquisar arquivos no computador, usar / para escolher habilidades do DSH, ver alterações com o git somente leitura e iniciar conversas em um seletor de pastas real;
- os espaços de trabalho do DSH aparecem como projetos; bifurcar uma conversa, ver limites de uso, uso acumulado e uso de contexto; quando o DSH oferecer suporte a `/compact`, compactar o contexto pelo celular;
- erros de modelo aparecem no celular; os celulares emparelhados são listados nas configurações e podem ser removidos.

</details>

<a id="all-features"></a>

## Todos os recursos

O acesso a modelos e a cota dependem da sua conta.

<details>
<summary><b>Modelos e pesquisa</b></summary>

Escolha o modelo conforme a tarefa, o raciocínio conforme a análise necessária e a velocidade conforme os modos disponíveis. O nível de detalhe orienta a resposta. Em **Web e ferramentas**, use a pesquisa para encontrar páginas e a leitura para abrir uma URL conhecida.

Alterações de velocidade e detalhamento no campo de entrada ou no menu de modelos são salvas apenas nessa conversa. As configurações do plugin definem os padrões para novas conversas; conversas existentes mantêm seus valores, a menos que você escolha **Seguir padrão**. Um subagente de assinatura do Codex herda a velocidade efetiva da conversa principal ou volta para Padrão se o modelo secundário não oferecer suporte a esse nível.

No menu do modelo, fixe uma conta de inferência para as próximas solicitações da conversa. A conta global e as solicitações em curso não mudam. Se a conta ficar indisponível, entre novamente ou escolha outra. A lista mostra o e-mail completo. Os apelidos ficam no perfil. Novas subtarefas podem usar a conta principal, a conta global no início ou uma conta fixa.

A seleção de conectores do ChatGPT por conversa vem desativada. Ative nas ferramentas da web e escolha a conta global do conector, a da inferência Codex ou uma conta fixa. Os subagentes do DSH respeitam os limites globais e dos agentes superiores. A troca de conta exige nova aprovação. Os resultados podem chegar a outro provedor de modelos.

A troca automática de conta vem **desativada por padrão**. Com várias contas do ChatGPT salvas, ative **Trocar de conta em caso de falha** para se recuperar após o esgotamento da cota ou erros repetidos de capacidade. Isso muda a conta ativa para solicitações futuras enquanto as solicitações em andamento terminam, com três novas tentativas por etapa por padrão e até oito para grupos maiores (no máximo uma na mesma conta).

| Recurso | O que você pode fazer | Disponibilidade / configuração |
| --- | --- | --- |
| **Login da assinatura** | Entre no ChatGPT e use os modelos da assinatura Codex sem uma chave de API | O chat normal não precisa do Codex CLI |
| **Sincronização do catálogo de modelos** | Lê os modelos e níveis de raciocínio disponíveis na sua conta, com atualização manual; o último catálogo sincronizado com sucesso é armazenado localmente por conta e permanece disponível durante a atualização em segundo plano após a reinicialização, por 24 horas; modelos marcados para descontinuação exibem a data ao lado do nome, sem alterar automaticamente sua seleção | Novos modelos aparecem quando são disponibilizados para sua conta; o catálogo da conta é a única fonte, portanto nenhum modelo é exibido quando você está desconectado ou quando não há leitura remota nem cache válido |
| **Lista de modelos** | Exibe ou oculta modelos individuais no seletor do campo de mensagem, na página Modelos; o seletor mantém os rótulos de modelo próprios do DSH (como o selo de modelo novo) | Apenas exibição; os modelos selecionados e as solicitações continuam funcionando |
| **Menu de modelos do campo de entrada** | Adiciona opções de velocidade e detalhamento pelos slots nativos de extensão do menu do DSH (o antigo seletor de substituição completa foi aposentado) sem conflitos com outras extensões. | Configure em Modelos. A preferência salva é mantida. |
| **Previsão de entrada (Beta)** | Após uma resposta concluída, o campo vazio pode sugerir a próxima mensagem (respeitando modelos dedicados de previsão e taxas de amostragem do servidor). Tab a insere em um rascunho editável. | Desativada por padrão em Modelos. Requer um modelo Codex compatível e acesso ao recurso. As solicitações podem consumir cota. |
| **Modelo padrão** | Escolhe o modelo com que uma nova conversa é iniciada, na página Modelos | Define a configuração de modelo padrão do DSH, a mesma que é alterada ao trocar de modelo em um chat; desmarque para seguir o padrão do DSH |
| **Nível padrão de raciocínio** | Escolhe um nível padrão para modelos de assinatura na página Modelos; Padrão do modelo segue a recomendação oficial do catálogo para cada modelo | As escolhas manuais têm prioridade. Níveis não compatíveis retornam ao padrão válido do modelo; escolhas manuais existentes nas conversas são preservadas |
| **Níveis de raciocínio** | Escolhe o nível de raciocínio compatível no campo de mensagem | Os níveis variam conforme o modelo |
| **Raciocínio Ultra** | Permite ao DSH delegar partes independentes adequadas a subtarefas nativas usando um nível de raciocínio compatível com o modelo. | Disponível apenas quando o modelo e o perfil do agente oferecem suporte. Separado do nível de velocidade Ultrarrápido. |
| **Modo Persistente (Experimental)** | Mantém conversas principais trabalhando, verificando e refinando tarefas longas dentro do escopo, com `codex_sleep` despertando antecipadamente ao receber novas mensagens do usuário. | Oferecido em conversas principais quando o catálogo da conta habilita `persistent` para GPT-6.3-Astra; tarefas longas podem consumir significativamente mais cota. |
| **Níveis de velocidade** | Alterna modelos compatíveis entre Padrão e Rápido; também inclui Ultrarrápido (Beta) quando o catálogo da conta o disponibiliza, com um indicador de raio | Padrão inicialmente. Rápido e Ultrarrápido consomem mais cota. As opções dependem da conta e do modelo. |
| **Detalhamento, instruções personalizadas e resumo** | Solicita respostas curtas, médias ou detalhadas, define até 1.500 caracteres de instruções personalizadas e o nível de resumo do raciocínio (também ajustáveis com aprovação via `codex_subscription_preferences`) | Segue o padrão do modelo, salvo alteração; as instruções personalizadas valem por turno para preservar o prefixo em cache |
| **Detalhe das imagens de entrada** | Escolhe o nível de detalhe Baixo, Alto, Original ou Automático para imagens enviadas ao modelo de chat, com ajuste seguro automático em modelos que rejeitam `low` ou `original` | Afeta os tokens de entrada; Automático por padrão |
| **Entrada de áudio nativa** | Anexa arquivos `.wav`, `.mp3`, `.m4a`, `.ogg`, `.opus` ou `.webm` diretamente como `input_audio` nativo em modelos compatíveis com áudio, como o GPT-6.3-Astra | Até 50 MiB por arquivo e por solicitação (até 8 arquivos de áudio); ativado apenas quando o catálogo do modelo anuncia `audio` |
| **Pesquisa na web por assinatura** | Automático, Codex ou provedores de pesquisa cadastrados no DSH | Configure em Web e ferramentas. Automático escolhe a origem conforme o modelo. Com configurações web compartilhadas, o plugin do DSH de busca e leitura mostra a mesma seleção. A leitura de páginas tem um ajuste separado. |
| **Fonte de leitura de páginas da web** | Leia URLs conhecidas na ordem escolhida, independentemente da pesquisa. | Na seção dedicada de Web e ferramentas, escolha linha por linha fontes atômicas como Codex, HTTP e DeepSeek Fetch API (provedores compostos são excluídos). As fontes são tentadas em ordem até o primeiro sucesso e fontes não listadas nunca são usadas. Escolher uma fonte já usada troca posições; escolher uma não usada substitui aquela linha. A primeira linha nunca oferece Parar; Parar em uma linha seguinte remove essa linha e as seguintes, e a linha final Parar só adiciona fontes não usadas até que todas estejam em uso. Algumas fontes podem cobrar; cancelamento ou recusa de permissão encerra toda a sequência. Fontes ausentes ou indisponíveis são mantidas e sinalizadas. |
| **Alternância para outros modelos** | Uma única opção impede que conversas em DeepSeek e outros modelos que não sejam Codex usem a pesquisa na web por assinatura, a geração de imagens e os conectores do ChatGPT | Configurações → Codex → Web e ferramentas; ativada por padrão; não afeta os modelos da assinatura Codex; o controle remoto pelo celular e a voz são iniciados por você e não são afetados |
| **Escopo da pesquisa** | Escolhe pesquisa ao vivo, indexada ou em cache, desativa a pesquisa ou restringe os domínios (filtragem no servidor e local) | Configure em Web e ferramentas. Aplica-se somente às pesquisas da assinatura do Codex. |
| **Tempo limite de inatividade do fluxo** | Define por quanto tempo uma solicitação pode ficar sem receber dados transmitidos antes de ser cancelada | 10 minutos por padrão; não é um prazo limite para a resposta inteira |
| **Orçamento de contexto** | Usa orçamentos padrão, estendidos ou personalizados por modelo | Limitado pelo catálogo de modelos |
| **GPT-Reserve** | Seleciona o modelo de reserva quando ele está disponível para sua conta | Experimental; não há garantia de uma cota de reserva separada |

</details>

<details>
<summary><b>Contas e cota</b></summary>

Em **Início → Cota da assinatura**, confira o saldo e o horário de redefinição. As janelas curta e semanal podem valer ao mesmo tempo. O detalhamento mostra o consumo passado e a previsão estima a duração pelo ritmo recente. Ative a cota no campo de mensagem para acompanhar o saldo durante a conversa.

| Recurso | O que você pode fazer | Disponibilidade / configuração |
| --- | --- | --- |
| **Várias contas** | Adiciona, alterna, remove ou desconecta todas as contas; consulta em paralelo a cota das contas salvas sem trocar de conta, com alternância automática opcional em caso de falha | Configurações → Codex → Início |
| **Detalhes da cota** | Exibe períodos curtos / semanais, janelas semanais do ChatPass, horários de redefinição, grupos de cota separados e diagnósticos de restrições de dispositivo ou assinatura | São exibidos apenas os períodos e grupos fornecidos pelo backend |
| **Destino da cota** | No cartão de cota, veja a divisão da cota semanal ou de 5 horas por modelo, interface, fonte e acionador | Com base no relatório oficial de uso: valores aproximados, podem apresentar atraso de um ou dois dias; oculto quando a conta não tem relatório |
| **Visão geral do uso** | No cartão de cota, veja os tokens acumulados, o dia de maior uso, sequências, o nível de raciocínio mais usado e um mapa de calor diário de seis meses | Com base nas estatísticas oficiais de uso; oculto quando a conta não tem estatísticas |
| **Créditos e cartões de redefinição** | Exibe Créditos adicionais (com avisos de vencimento), limites mensais de gastos em Créditos ou USD e cartões de redefinição disponíveis | Exibidos quando fornecidos para sua conta |
| **Cota no campo de mensagem** | Exibe a cota restante como porcentagem ou barra de progresso durante o chat | Desativada por padrão; escolha o modo de exibição |
| **Estimativa de duração** | Passe o cursor sobre a cota no campo de mensagem ou clique nela para ver quando o uso recente a esgotaria | Beta; estimativa opcional, não é uma garantia |
| **Alertas de cota** | Usa limites fixos, antecipados ou personalizados para períodos curtos / longos | 20% restante por padrão; pode ser desativado |
| **Resgatar cartões de redefinição** | Usa um cartão de redefinição disponível após confirmação | Proteções de confirmação e espera; o servidor determina o resultado |
| **Tentar novamente após a redefinição** | Aguarda a confirmação da redefinição do período curto antes de continuar | Desativado por padrão; a espera pode ser interrompida |

</details>

<details>
<summary><b>Imagens e esboços</b></summary>

Gere uma imagem nova ou indique uma edição específica com uma referência ou um marcador com comentário. Fechar o visualizador salva os marcadores. **Adicionar ao campo de entrada** coloca o conteúdo em um rascunho para revisar antes de enviar. Exporte PNG para compartilhar ou um rascunho nativo para preservar camadas e traços editáveis.

| Recurso | O que você pode fazer | Disponibilidade / configuração |
| --- | --- | --- |
| **Geração de imagens** | Gera imagens pela sua assinatura (GPT Image 2 por padrão, além de 2.5 / 2.6 Flare e Sunburst experimentais); solicite PNGs com fundo transparente ou GIFs animados quando necessário | Ativada por padrão, pode ser desativada; GIFs animados dependem da disponibilidade do serviço na conta |
| **Edição de imagens de referência** | Continua aprimorando uma imagem ou animando quadros estáticos/spritesheets em GIF com anexos da conversa ou referências locais permitidas | Ativada por padrão, pode ser desativada |
| **Visualização e download de imagens** | As imagens concluídas aparecem após a resposta, sem expandir a atividade da ferramenta; amplia, desloca, ajusta à janela e baixa os originais verificados | Visualizador integrado; imagens mais antigas podem ter apenas prévias |
| **Marcações por região e ferramentas oficiais do visualizador** | Use as ações integradas do visualizador para Remover fundo, pincel de máscara Apagar, Redimensionar proporções (1:1 / 3:4 / 9:16 / 4:3 / 16:9) ou marcadores numerados com notas | Fechar o visualizador salva as notas. Use Adicionar ao campo de entrada para incluir a imagem, a máscara ou as notas no rascunho. |
| **Tela de desenho manual** | Escolhe uma proporção e desenha com caneta, lápis, marcador e borrachas | Beta; a tela de desenho fica desativada por padrão |
| **Formas e texto** | Desenha linhas, setas, formas, curvas nativas e texto / objetos editáveis | Disponível na tela de esboço |
| **Gradientes, desfoque, mesclagem e recorte** | Preencha com gradientes lineares / radiais; adicione desfoque (brilho, sombra, névoa), modos de mesclagem (multiplicação, tela, sobreposição, …) e recorte de formas a um traço; as camadas também podem ter um modo de mesclagem | Tudo permanece como propriedades editáveis e é preservado ao mover, dimensionar, criar rascunhos e exportar; o agente obtém o mesmo por meio de gradientes SVG, `feGaussianBlur`, `mix-blend-mode` e `clip-path` |
| **Camadas e importação de imagens** | Trabalhe em camadas e traga imagens para a tela | As imagens são gerenciadas como camadas |
| **Suavização e navegação** | Suavize traços completos após soltá-los; mova a tela, amplie, desfaça e refaça | Os atalhos podem ser personalizados ou desativados |
| **Vários rascunhos** | Salve e reabra até 20 rascunhos locais | Armazenados no navegador atual |
| **Importação e exportação** | Exporte PNG ou rascunhos nativos que preservam traços editáveis | Os rascunhos podem ser importados novamente para continuar a edição |
| **Desenho pelo agente** | Peça ao agente para desenhar com `@sketch`, acompanhe o progresso e interrompa-o; o agente pode desenhar etapas completas em SVG, importadas como traços nativos editáveis; com uma referência, ele pode comparar lado a lado, ler um mapa de calor das diferenças, ampliar uma região, medir cores e posições de bordas e desfazer, e cada lote informa como o erro mudou | Beta; desativado por padrão, requer a tela. As ferramentas apenas medem e exibem; nunca desenham pelo modelo |
| **Reprodução e vídeo** | A reprodução refaz os traços em ordem. Inicie a gravação separadamente para visualizar e salvar um vídeo WebM. | O vídeo é pré-visualizado no quadro e só é salvo quando você clica em Salvar vídeo; nada é baixado automaticamente |
| **Prévia do resultado para o modelo** | Retorne uma imagem da tela após desenhar para análise posterior | Beta; desativado por padrão, adiciona uso de entrada de imagem |

</details>

<a id="codex-subtask-runtime"></a>

<details>
<summary><b>Recursos avançados e manutenção</b></summary>

O controle remoto conecta o app ChatGPT ao DSH em execução. A chamada de voz serve para falar na conversa e a subtarefa serve para delegar parte do trabalho. Se algo falhar, abra **Celular e mais → Diagnóstico para suporte** para identificar o requisito ou a operação recente em questão.

| Recurso | O que você pode fazer | Disponibilidade / configuração |
| --- | --- | --- |
| **Controle remoto pelo celular** | Controle o DSH no computador pela seção Codex do app móvel do ChatGPT: inicie, continue e arquive conversas, alterne o modelo e as permissões, responda a aprovações e perguntas; DeepSeek e qualquer outro modelo do DSH funcionam | Beta; desativado por padrão; Configurações → Codex → Celular e mais → Controle remoto pelo celular, emparelhe por QR ou código manual |
| **Conversa por voz (Beta)** | Inicie uma chamada falada no campo de mensagem com interrupção natural e encerramento por voz; oferece suporte a chamadas nativas diretas na área de trabalho Linux via GStreamer WebRTC ou continuação no navegador quando WebRTC não estiver disponível. | Desativada por padrão em Celular e mais. Permita o acesso ao microfone quando solicitado. |
| **Skydive no Mac (Beta)** | Controle o Skydive no ChatGPT para Mac no Mac anfitrião por meio de um auxiliar Swift próprio compilado localmente (verificando o Team ID `2DC432GLL2` da OpenAI), retornando texto OCR ou PNGs limitados da janela com propagação automática de Parar ao cancelar ou expirar. | Somente macOS 26+ (requer Xcode Command Line Tools e uma instância aberta do ChatGPT Skydive); desativado por padrão em Web e ferramentas, exigindo aprovação única do DSH por tarefa. |
| **Windows Skydive (Beta)** | Um auxiliar .NET compilado localmente verifica o aplicativo e o campo vazio. Retorna texto ou uma janela em PNG. | Desativado por padrão. Volte ao Skydive em até 12 s após cada aprovação. Pode controlar a área de trabalho e consumir a cota do ChatGPT. Verifique resultados incertos. |
| **Subtarefas independentes do Codex** | Use sua assinatura para as subtarefas do Codex e escolha o modelo e o nível de raciocínio. | Instale o subagente Codex nos plugins do DSH. Em Web e ferramentas → Subtarefas independentes, prepare a CLI se for solicitado e selecione Codex (assinatura). |
| **Compactação de contexto na nuvem** | Continue conversas longas usando a compactação do Codex, preservando o histórico do DSH e a compactação nativa | Beta / experimental; desativado por padrão, as solicitações com o recurso ativado usam SSE |
| **Transporte por WebSocket** | Reutilize conexões e transferências de contexto de forma experimental, com uso de SSE como alternativa em caso de falha na conexão | SSE por padrão. Solicitações acima do limite de WebSocket anunciado pelo servidor mudam para SSE antes do envio. |
| **Revisor do Codex para revisão automática** | A revisão automática do DSH avalia chamadas de ferramentas com o modelo de revisão próprio do Codex; o DSH mantém sua política de revisão e o fluxo de permitir/negar | Beta; desativado por padrão, aplica-se quando o catálogo da sua conta oferece o modelo |
| **Conectores do ChatGPT** | Permita que o DeepSeek ou qualquer modelo do DSH use os apps conectados ao ChatGPT (GitHub, Gmail, Google Drive, Calendar e outros), seguindo a conta ativa ou uma conta salva fixada; a aprovação de escrita segue o modo escolhido e as permissões atuais da sessão do DSH | Desativado por padrão, Configurações → Codex → Web e ferramentas → Conectores do ChatGPT; conecte os apps primeiro no ChatGPT |
| **Diagnóstico de suporte** | Crie um relatório JSON sem dados sensíveis, disponível para copiar ou baixar. | Configurações → Codex → Celular e mais → Diagnóstico de suporte. |
| **Limpeza do cache de previsão** | Verifique e limpe o histórico local de previsão de cotas | Preserva o login, os rascunhos, os originais e as dependências compartilhadas |

</details>

<a id="agent-reference"></a>

### Referência para agentes e colaboradores

O DSH gerencia conversas, aprovações de ferramentas e permissões do espaço de trabalho. O plugin oferece a conexão com o Codex e as configurações e ferramentas acima. Para investigar um recurso indisponível, confira a versão do DSH, as capacidades da conta, o modelo e a configuração antes de rastrear a ferramenta ou a solicitação.

[Guia detalhado (inglês)](docs/GUIDE.en.md) · [Contrato da ferramenta de esboço (inglês)](docs/sketch-agent.md) · [Configurações padrão](src/preference-fields.js) · [Índice de desenvolvimento e documentação (em inglês)](docs/DEVELOPMENT.md)

<a id="reuse-cache-when-changing-effort"></a>

### Reutilizar cache ao alterar o nível

Ativada por padrão em **Configurações → Codex → Modelos → Avançado**. Pode ajudar modelos compatíveis a reutilizar o cache ao mudar o nível de raciocínio. O cache normal de prompts continua disponível com a opção desativada.

[Funcionamento e limites (em inglês)](docs/GUIDE.en.md#reuse-cache-when-changing-effort)

<a id="update-and-uninstall"></a>

## Atualizar e desinstalar

Encontre este plugin na página **Plugins** do DSH e use a opção de atualização ou desinstalação. Siga as instruções de reinicialização, se houver. Desinstalar este plugin não remove outros plugins.

<details>
<summary>Comandos do terminal</summary>

```sh
dsh plugin --profile web update dsh-codex-subscription@3.7.0
```

Execute somente quando quiser desinstalar:

```sh
dsh plugin --profile web remove dsh-codex-subscription
```

</details>

<a id="troubleshooting"></a>

## Solução de problemas

<details>
<summary>Qual é a relação disso com o pacote oficial Codex (dsh-hooks-codex) na lista de plugins?</summary>

Eles não têm relação e podem ser instalados juntos. Os pacotes oficiais de hooks permitem que o DSH execute configurações de hooks no estilo Codex e compatíveis (scripts executados antes e depois das chamadas de ferramentas). Este plugin inicia sessão com sua assinatura do ChatGPT e oferece modelos Codex, cota, busca, imagens e controle remoto pelo celular.

</details>

<details>
<summary>Não há o comando dsh no seu computador?</summary>

No DSH, use **Plugins → Add plugin** e cole o nome do pacote. Não é necessário configurar nada pelo terminal.

</details>

<details>
<summary>Você tem várias instalações do DSH ou está faltando um plugin?</summary>

Instale pelo DSH que você realmente usa. Para instalar pelo terminal, execute os comandos no ambiente DSH desejado e confira o perfil correspondente. Não exclua perfis nem altere o PATH do sistema para forçar uma instalação.

</details>

<details>
<summary>Como relatar um problema?</summary>

Após reproduzir o problema, abra **Configurações → Codex → Celular e mais → Diagnóstico para suporte** e selecione **Criar relatório** e **Baixar relatório**. Anexe o JSON, os passos e as versões ao [relato do problema](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml).

</details>

<details>
<summary>Preciso da linha de comando do Codex?</summary>

A CLI é necessária para subtarefas independentes com Codex (assinatura). Chat, imagens e subtarefas nativas do DSH funcionam sem ela. [Guia de instalação e desinstalação (em inglês) →](docs/GUIDE.en.md#codex-subtask-runtime)

</details>

<a id="positioning-and-boundaries"></a>
<a id="scope-and-support"></a>

<a id="project-and-support"></a>

## Projeto e suporte

- **Somente assinatura ChatGPT / Codex**, com suporte aprofundado: cota e previsão, imagens e esboços, subtarefas, diagnósticos. Assinaturas de outros provedores não fazem parte do escopo.
- **Falhas explícitas**: as solicitações nunca recorrem silenciosamente a outra opção paga, e nunca são inventadas janelas de cota que a conta não retorna.
- **Acompanha os lançamentos oficiais do DSH**: cada lançamento é validado de ponta a ponta (instalação, inicialização, remoção e reinstalação) nos canais oficiais do DSH, como latest e next; as versões verificadas são registradas nas [notas de compatibilidade](docs/DEVELOPMENT.md#compatibility).
- Os modelos, a cota e os recursos dependem do que sua conta realmente retorna; o backend do ChatGPT e o DSH podem mudar de forma independente.

Este projeto da comunidade não é afiliado nem endossado pela DeepSeek ou pela OpenAI.

- Use o [formulário de relato de bugs](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml) para enviar comentários sobre o projeto.
- Use o [formulário de solicitação de recursos](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=feature-request.yml) para sugerir melhorias específicas ao produto.
- Correções específicas e melhorias de compatibilidade são bem-vindas; consulte [CONTRIBUTING.md](CONTRIBUTING.md).
- Para conversar sobre plugins do DSH, acesse [DeepSeek Harness Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Leia [SECURITY.md](SECURITY.md) antes de relatar problemas sensíveis.

Se este projeto for útil, o [botão Star](https://github.com/WSL043/dsh-codex-subscription/stargazers) ajuda mais usuários do DSH a encontrá-lo.

<a href="https://star-history.com/#WSL043/dsh-codex-subscription&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date&theme=dark" />
    <img alt="Histórico de Stars" src="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date" />
  </picture>
</a>

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **Português** · [MITNC-1.0](LICENSE)

[![powered by dsh](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
