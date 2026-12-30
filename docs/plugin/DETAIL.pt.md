Entre no ChatGPT em **Início** e escolha um modelo Codex no campo de conversa. Esta página compartilha a configuração com **Configurações → Assinatura Codex**.

### Recursos e onde configurá-los

- **Início** — Contas (com visão paralela de cota e alternância automática opcional), cota restante, limites em créditos ou USD, renovação, previsões e cota no campo de entrada.
- **Modelos** — Modelos visíveis, nível de raciocínio (incluindo Ultra e Persistente), velocidade, detalhe das respostas, instruções personalizadas e extensões nativas do menu.
- **Web e ferramentas** — Provedores de busca e leitura ordenada de páginas, conectores do ChatGPT (com conta fixada opcional), Skydive no Mac e no Windows e execução de subtarefas.
- **Criar** — Geração e edição com anexos ou arquivos locais como referências, ações do visualizador (remover fundo, máscara apagar, redimensionar e comentários) e tela de esboço.
- **Celular e mais** — Conversas por voz (incluindo chamadas nativas na área de trabalho Linux), acesso remoto pelo App do ChatGPT, estado da conexão e diagnóstico.

### Custos e requisitos

- As conversas Codex usam sua assinatura do ChatGPT sem chave de API da OpenAI. A busca e a leitura ordenada de páginas têm provedores separados. Codex usa a assinatura; DeepSeek Search / Fetch API segue a cobrança da respectiva API; HTTP usa a leitura normal de páginas do DSH.
- O backend oficial de subagentes Codex precisa de seu componente CLI, instalado na página de Plugins do DSH e preparado em **Web e ferramentas → Subtarefas independentes** se solicitado. Conversas, buscas, imagens e Skydive no Mac e no Windows não exigem Codex CLI adicional.
- O modelo pode ler imagens locais permitidas (e áudio `.wav` / `.mp3` / `.m4a` / `.ogg` / `.opus` / `.webm` nativo em modelos compatíveis). Fechar o visualizador salva os comentários. **Adicionar ao campo de entrada** insere a imagem, máscara ou instruções em um rascunho.
- As previsões usam o histórico salvo e variam com o ritmo de uso e outros dispositivos. As opções Beta precisam ser ativadas e dependem da conta e da plataforma.

[Guia de uso](https://github.com/WSL043/dsh-codex-subscription/blob/main/README.pt.md) · [Relatar um problema](https://github.com/WSL043/dsh-codex-subscription/issues)

### Subtarefas e conexão direta

- Confira contagem, etapa, duração, uso e resultados na atividade ou cancele uma tarefa. Há indicadores no Better Sidebar. Total de tokens, última entrada e janela do modelo ficam separados. (#332 · @Glacierelk)
- Nas subtarefas, ative o adaptador compatível com DSH (baixado do npm em cache privado) e a preferência pelo Codex CLI global. Deixe o caminho vazio para detecção automática.
- A conexão direta experimental do Skydive no Windows vem desativada. O protocolo não documentado pode mudar. Peça ao Skydive para ler um número. Aprove uma vez e escolha a janela no editor. A OpenAI recebe a tarefa e a janela somente para leitura com a cota da conversa. Sem microfone, controle ou novas tentativas. Se necessário, use o DSH Web local. Pare quando quiser. (#333)

### OpenAI Sound

- Reproduza ou baixe o WAV no cartão de `codex_sound`. Expanda o nome para ver o caminho. Os registros da v3.6.8 funcionam se o arquivo permanecer no espaço de trabalho original. (#331)
- O botão de atividade fica oculto quando não há tarefas em andamento. Consulte o histórico nos detalhes da cota.

- Em Conectores do ChatGPT, escolha Escrever após aprovação e peça “Gere 10 segundos de chuva suave com Sound”. Para música instrumental original, ambientes e efeitos (0,1–180 s), `codex_sound` retorna o caminho local do WAV. (#331)
- Usa a conta de inferência da conversa, independentemente do conector normal. Exige acesso ao Sound, gravação binária e permissão de escrita no espaço de trabalho. Consome cota sem reenvio automático ou troca para outro serviço pago.

[Histórico de alterações · v3.7.2](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v372-pt)
