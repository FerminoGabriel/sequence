# Validação Bluetooth — 18/12/2026

## Concluído

- Build web e validação sintática de todos os scripts compilados.
- Doze testes automatizados aprovados localmente e na primeira execução Linux do GitHub Actions.
- Compilação nativa Swift/iOS para simulador aprovada na execução [50389412140](https://github.com/FerminoGabriel/sequence/actions/runs/50389412140). Não exige assinatura para simulador.
- Compilação Kotlin/Android e APK debug aprovados na execução [50401268798](https://github.com/FerminoGabriel/sequence/actions/runs/50401268798), após corrigir o pacote obsoleto `tools` do instalador do SDK.
- Aplicativo Android de teste gerado no artefato **Noite-de-Jogos-Android-debug** dessa execução.

Os testes cobrem regras preservadas para quatro jogadores, seis jogadores com cinco cartas em dois trios, cartas privadas para seis perspectivas, deduplicação, revisão obsoleta, reserva de identidade, retomada do estado salvo, deltas e recuperação por snapshot, CRC e fragmentos fora de ordem, perda de ACK, cinco links simultâneos de teste, partidas completas com bots, seis sessões criptografadas, reconexão e rejeição de cifra alterada.

A simulação usa um adaptador de teste em Node. Nenhum desses resultados equivale a uma conexão BLE entre telefones físicos.

## Limites deste ambiente

O computador Windows tem Java 8 e não dispõe de SDK Android nem Xcode. As compilações nativas foram executadas nos runners Linux/macOS do GitHub. A ferramenta de navegador não encontrou um navegador disponível nesta sessão; a validação visual da WebView e a navegação real da interface não foram concluídas aqui.

## Ainda depende de aparelhos reais

| Cenário | Situação |
| --- | --- |
| Android anfitrião + Android convidado | Pendente |
| iPhone anfitrião + iPhone convidado | Pendente |
| Android anfitrião + iPhone convidado | Pendente |
| iPhone anfitrião + Android convidado | Pendente |
| Quatro aparelhos durante partida inteira | Pendente |
| Seis aparelhos / cinco centrais simultâneas | Pendente por modelo de anfitrião |
| Permissões recusadas, Bluetooth desligado e reativado | Pendente |
| Distância, interferência e limites reais de MTU | Pendente |
| App minimizado, tela bloqueada e retorno ao primeiro plano | Pendente |
| Encerrar/reabrir anfitrião e retomar a mesma sala | Pendente |
| Interface em telas Android/iPhone/iPad | Pendente |
| Medição de descoberta e latência mediana/p95 | Pendente |

Para testar sem internet, desligue dados móveis e Wi-Fi antes de abrir o app nativo, mantendo apenas Bluetooth ativo. Em Android até 11, mantenha a localização do sistema ativada por exigência do scanner BLE. Isso não significa ligar Wi-Fi nem fornecer localização ao aplicativo.

O modo WebRTC/Wi-Fi/QR continua disponível como alternativa. Ele só deve ser removido da versão nativa após aprovação da matriz física acima. Nenhuma alegação de suporte universal a seis aparelhos foi feita.

Procedimentos de build e instalação: [BLUETOOTH.md](BLUETOOTH.md).
