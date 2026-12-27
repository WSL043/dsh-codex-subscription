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

### Cota por conversa e testes manuais

- Em Início, abra Testar cota na lista de contas e confirme de 1 a 4 contas. Cada uma envia uma solicitação real que pode consumir cota. Não é possível desfazer o envio. Compare o saldo e as renovações. O sucesso não garante um novo período. A atualização normal não inicia testes. (#323)
- Com `codex_quota`, a IA lê o saldo e as renovações da conta fixada sem revelar a identidade. Outros modelos podem consultar esses dados quando os recursos de assinatura estão ativados para eles. (#329)
- Trocar a conta de inferência retoma apenas a conversa em espera. Fixar a mesma conta não gera outra tentativa nem afeta as demais conversas fixadas. (#330)

[Histórico de alterações · v3.6.7](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v367-pt)
