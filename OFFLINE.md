# Jogar sem internet

Abra https://ferminogabriel.github.io/sequence/ uma vez com internet em cada aparelho. Toque em **Atualizar** se aparecer e aguarde a confirmação de que os jogos estão preparados para abrir sem internet. Depois disso, a partida não depende de internet nem do Supabase.

## Sozinho

Escolha **Offline · bots**. A partida fica salva no próprio aparelho.

## Com amigos no iPhone, iPad, Android ou computador

Os aparelhos precisam estar no mesmo Wi-Fi ou hotspot. Essa rede não precisa ter acesso à internet. Escolham **Amigos próximos** e abram o mesmo jogo.

1. Uma pessoa toca em **Criar sala**. O convite aparece automaticamente.
2. As outras tocam em **Entrar na sala**. A câmera do jogo abre para ler o convite.
3. Aparece um QR de resposta no aparelho do convidado. O anfitrião toca em **Ler resposta do amigo** e aponta a câmera do jogo para ele.
4. A conexão termina automaticamente. Cada pessoa escolhe seu personagem e o anfitrião inicia. Bots ocupam os lugares livres. Repita o convite para os demais amigos.

No iPhone, permita a câmera quando solicitado. Algumas versões do Safari precisam dessa permissão também para preparar a conexão local. A câmera é liberada ao terminar; o jogo não transmite imagens, áudio ou vídeo entre os jogadores. Use a câmera aberta pelo botão do jogo para ler os QR, não é necessário abrir o app Câmera do iPhone.

## Usar links em vez de QR

Cada tela de convite/resposta também tem **Compartilhar link**, **Copiar link** e uma opção para colar o link ou código recebido. Assim, o QR não é obrigatório quando há uma maneira de transferir os links entre os aparelhos.

O convite e a resposta ainda precisam ser trocados: um navegador não descobre outros navegadores automaticamente sem um servidor ou aplicativo nativo. Um link não cria uma sala na internet nem muda o transporte local.

Sem internet, AirDrop é uma alternativa em aparelhos Apple conectados ao mesmo roteador Wi-Fi. A Apple exige desligar Acesso Pessoal para usar AirDrop; se estiverem dependendo do hotspot de um iPhone, mantenham o fluxo guiado por QR ou usem outro meio local de compartilhar os links. WhatsApp/iMessage não são necessários para o fluxo por QR.

Ao abrir um link de resposta no mesmo navegador do anfitrião, o jogo tenta encaminhá-la para a aba onde a sala foi criada. Volte a essa aba. Se o Safari e o app instalado mantiverem armazenamentos separados, use **Copiar resposta** e cole na tela do convite original.

## Se não conectar

- Conecte todos ao mesmo Wi-Fi/hotspot e mantenha o jogo aberto.
- No iPhone, autorize a câmera deste site no Safari quando solicitado e tente novamente.
- Use o QR inteiro, sem cortar suas bordas brancas. O novo leitor usa mais resolução e aceita cores invertidas.
- Se a preparação falhar, a tela informa o motivo e oferece **Tentar novamente**. Não é necessário copiar endereços IP ou configurar Bluetooth.
- Algumas redes de convidados e hotspots isolam os aparelhos. Nessas redes, uma conexão local direta pode ser bloqueada, mesmo com o QR lido corretamente.

O anfitrião deve ficar com o jogo aberto e desbloqueado. O chat de texto, os efeitos e a resenha funcionam localmente; a voz da sala online usa internet.

Os testes automatizados verificam a geração e a leitura real dos pixels dos QR, formatos antigos/novos, links, câmera inline, liberação da câmera, cancelamento e conexão sem STUN/TURN. O comportamento em um iPhone físico ainda precisa ser conferido. A versão nativa Bluetooth continua separada; veja [BLUETOOTH.md](BLUETOOTH.md).

Referências: [restrições ICE documentadas pelo WebKit](https://webkit.org/blog/7763/a-closer-look-into-webrtc/), [requisitos do AirDrop na Apple](https://support.apple.com/119857).
