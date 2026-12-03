# Como jogar Bitor Quest

Bitor Quest é um RPG para uma pessoa só. Você joga com o protagonista; um modelo de IA narra o mundo
e dá voz a todos que vivem nele (o Claude, ou um modelo da Venice ou da NanoGPT: você escolhe); um
conjunto pequeno de regras de mesa, chamado Penta, decide o que dá certo. In English:
[PLAYING.md](PLAYING.md).

## Do que você precisa

- Um navegador, no computador ou no celular.
- Uma chave de API sua de um dos três serviços que podem conduzir o jogo: Claude, Venice ou NanoGPT
  (veja abaixo). Você coloca crédito no serviço e paga a ele pelo que jogar. Defina lá um limite de
  gastos para a chave, além do limite diário no aplicativo.
- Ou nada, só para conhecer: **Experimentar sem chave** usa um narrador de demonstração que responde
  com textos prontos, não envia nada e não custa nada.

As suas chaves e as suas histórias ficam no seu aparelho. O aplicativo envia o que você joga só para
os serviços que você escolheu, cada um com a própria chave, e para mais nenhum lugar.

## Quem conduz o jogo

Três serviços podem conduzir o jogo, cada um com uma chave sua. Dê ao aplicativo uma, duas ou as
três, em Configurações, "Serviços e chaves".

- **Claude**, da Anthropic: a narrativa mais rica, e histórias longas continuam baratas porque o que
  já foi lido fica no cache. Chave: o Claude Console, em platform.claude.com (separado de uma
  assinatura do claude.ai). Coloque crédito, crie uma chave só para este aplicativo e defina um
  limite mensal para ela.
- **Venice**: privada. Os modelos próprios dela não guardam nada do que você envia, e muitos são sem
  censura. Chave: venice.ai/settings/api. Coloque crédito e crie uma chave só para este aplicativo;
  se a Venice oferecer uma opção de privacidade para a chave, escolha **Private models only**, para
  que a própria chave recuse qualquer modelo que não seja privado. No aplicativo, **Só os modelos
  próprios da Venice** (ligado desde o início) deixa os outros modelos da Venice fora do jogo.
- **NanoGPT**: centenas de modelos de muitas empresas, alguns deles sem censura. A maioria repassa o
  que você envia para a empresa que os roda. Chave: na página de API da sua conta em nano-gpt.com,
  depois de colocar saldo. No aplicativo, **Só provedores privados** envia a história só a
  provedores que prometem não guardar nada dela (alguns modelos então não respondem). A NanoGPT
  também pode apagar nomes e outros dados pessoais antes de um modelo vê-los; o jogo pede que ela
  não faça isso, para que a história chegue inteira.

Em Configurações, "Modelos", **Quem conduz o jogo** coloca todos os papéis num só serviço: o Claude,
com uma das suas predefinições, ou a Venice ou a NanoGPT, com um modelo para cada papel escolhido na
lista atual do serviço. Ou misture: o narrador, o árbitro, o escriba, o construtor de mundos e o
modelo que lê imagens têm cada um o seu modelo, de qualquer serviço para o qual você tenha chave, e
cada pedido vai só para o serviço do seu modelo. Para manter uma história totalmente privada, coloque
todos os papéis nos modelos próprios da Venice.

Misturar tem um porém. Quando outro serviço escreve a história, mas o Claude ainda julga as suas ações
ou mantém os registros, o Claude lê cada cena, e por isso a política de uso da Anthropic vale para
tudo.

Alguns modelos abertos seguem o formato do jogo pior que o Claude: escrevem os diálogos como num
romance ("Arriscado demais", diz ela), nomeiam quem fala de qualquer jeito, ou deixam escapar as notas
do jogo no meio da história. O jogo lê essas respostas como lê as do Claude, põe no balão de quem fala
cada fala que consegue atribuir, e lembra o modelo do formato a cada turno. De vez em quando um modelo
aberto também escreve uma palavra em outra língua ou alfabeto (chinês ou russo numa história em
português): o jogo pede ao modelo a palavra certa e a põe no lugar antes de guardar o turno.

Os serviços acrescentam e desativam modelos. Quando um que você escolheu vai ser desativado, ou não é
mais oferecido, as Configurações avisam no papel que o usa, e um turno enviado a um modelo que saiu do
ar diz qual é.

## Quanto custa

Com os modelos recomendados do Claude, um turno custa bem menos de um centavo de dólar: algumas
centenas de turnos por dólar. Na Venice e na NanoGPT, depende dos modelos que você escolher; a lista
mostra o preço de cada um. Cada turno mostra quanto custou, a tela Uso soma os gastos por dia e por
história, e o jogo pausa quando os gastos do dia chegam ao limite que você definiu. Construir um mundo
seu custa alguns centavos, uma vez só.

## Para começar

1. **A história de exemplo.** "The Glass Road" coloca você no lugar de Aren, um mensageiro da Costa
   das Lanternas, no décimo segundo dia de uma viagem, levando uma carta lacrada pela qual há gente
   disposta a matar. É o jeito mais rápido de ver como o jogo funciona. (A história de exemplo está
   em inglês.)
2. **Um personagem seu na Costa das Lanternas.** A mesma costa, no seu primeiro dia lá, como um
   estranho. Ninguém conhece você ainda.
3. **Um mundo seu.** Descreva-o com as suas palavras (algumas linhas bastam, e pode ser tão longo quanto quiser), cite um cenário que o construtor de mundos já conheça, ou
   entregue ao aplicativo um documento seu (um arquivo de texto, Markdown ou PDF: as anotações da
   sua campanha, um livro de cenário). Diga quem você quer interpretar e como a mesa deve funcionar
   (quão mortal, com quais poderes, com ou sem romance), e escolha o português como língua da
   história. Se quiser, defina também o **poder** do mundo: como um novo herói começa (Novato,
   Veterano, Campeão ou Lenda: 5, 7, 10 ou 12 pontos), quão fortes são a maioria das pessoas dali (não
   lutam, sabem se defender, ou são lutadores treinados) e as escalas de poder. O que ficar em "Pela
   minha descrição" o construtor escolhe; o que você definir, ele segue. Os lutadores que a história
   traz por acaso (um capanga, um lutador de arena, uma fera) não são mais fortes que a maioria das
   pessoas dali no começo, e crescem conforme o seu herói ganha experiência; quem puder se igualar a
   você é alguém do mundo, conhecido pelo nome. Em pontos: quem não luta tem cerca de 2, um lutador
   fraco cerca de 4, um capaz cerca de 7, um perigoso cerca de 11. Muito acima de todos, como em One
   Punch Man? Os pontos param na Lenda (12): dê escalas de poder ao mundo e faça o seu herói da escala
   Sobre-humana. Página em branco? Comece por um dos mundos sugeridos, ou sorteie um. O construtor de mundos faz algumas perguntas, constrói o mundo em sete passos, com o
   preço à vista antes de qualquer gasto, e você lê o resultado antes de aceitar. Você também pode
   escrever as **leis** do mundo, o que é sempre verdade lá ("Não existe magia", "Os mortos continuam
   mortos"): o narrador as recebe palavra por palavra a cada turno de toda história ali. As leis da sua
   descrição são encontradas durante a construção e aparecem quando você lê o resultado; para um mundo
   construído antes, o cartão dele em Mundos pode encontrá-las por menos de um centavo. **O que o
   narrador sempre recebe sobre este mundo**, a descrição curta do construtor que vai a cada turno,
   aparece ao lado das leis (pode ter spoilers) e é sua para mudar: quando você lê o mundo, no cartão
   dele em Mundos para as histórias começadas depois, e nas Configurações de uma história só para ela.
   Depois você cria
   um personagem para ele: o construtor propõe uma ficha (com a sua idade, altura e físico, e algumas
   linhas sobre quem você é, que o narrador lê em todas as cenas), as regras a conferem, e você pode
   mudar qualquer parte. Escolha antes, na mesma tela, **com que força você começa**: o nível do mundo
   é só o de costume, e a proposta é feita com os pontos que você escolheu. Abaixo dos seus números, a
   ficha diz como você se sairia um contra um com um lutador fraco, um capaz e um perigoso deste mundo.
   Entre as vantagens, **Criar um ataque especial** dá a você um ataque só seu, até três: o nome e a
   aparência são seus e não mudam nada nas regras, que veem só o que ele soma (+2 na Força ou no Poder
   de Fogo num golpe, por energia) e o que você soma a ele, cada coisa com o seu preço: amplo, lento,
   paralisante, penetrante, perigoso, perto da morte, poderoso ou preciso. Um corte de fogo e um toque
   do trovão com as mesmas escolhas são o mesmo ataque.
   A história não começa sem a idade do seu
   personagem: se você começar com a ficha em branco, escreva-a. Se alguém começa a história ao seu
   lado, **Quem viaja com você** permite dizer como é, a idade, a altura, o físico e o temperamento,
   e quem é, com as suas palavras ou a partir de uma imagem (uma captura de tela serve: ela é
   descrita uma vez e não fica guardada). Dá para fazer o mesmo depois, no perfil, com o lápis. A
   história então abre com algumas linhas sobre quem você é, onde está e por quê, antes de tudo. Num
   mundo em que você já jogou, você escolhe como a nova história começa: como o mundo foi construído,
   com a abertura, os companheiros e os laços do primeiro herói; como um estranho que chega onde o
   mundo começou, sem ninguém conhecer você e nada começado; ou **do seu jeito**, onde e como dizem as
   suas palavras sobre o seu personagem. Do seu jeito, o construtor de mundos escreve a abertura para
   você: onde você começa, quem do mundo você já conhece, até três pessoas ligadas a você (uma irmã, um
   velho mestre) e algumas situações por perto, com o preço à vista antes de qualquer gasto. Um mundo é
   escrito para ser compartilhado: o laço de alguém com o primeiro herói ("a sua irmã mais nova") fica à
   parte, e cai para um estranho ou para um começo do seu jeito; o que mais no mundo ainda fala do
   primeiro herói é reescrito antes, em geral por menos de um centavo.

## Um turno

Escreva o que o seu personagem faz ou diz, com as suas palavras. Então:

- O **árbitro** lê e decide se alguma regra se aplica. Quase tudo simplesmente acontece. Quando o
  resultado é incerto e falhar seria interessante, rola-se um dado. **Quem rola é você**: o dado
  espera você tocar nele (ou no botão Rolar, ou em Espaço), e nada mais é narrado até ele parar.
  Numa luta, cada golpe é uma rolagem, e "Todos" rola de uma vez o que falta da rodada. Se preferir,
  em Configurações, "Narração", "Rolar os dados você mesmo" deixa o aplicativo rolar.
- O **narrador** conta o que acontece.
- Quando uma cena termina, o **escriba** faz o registro dela, para que a história se lembre.

O "Para", ao lado da caixa de texto, dirige as suas palavras a uma pessoa da cena, ou a um grupo.
Quem acabou de falar com você aparece primeiro ali e no painel de pessoas, onde todos que estão na
cena têm **Conversar**. Alguém que o narrador traz para a cena ao fazê-lo falar fica ali enquanto você
ficar: uma pessoa que você conhece volta para onde estava quando você sai, e um passante inventado
pela história (um carregador, "a mulher da barraca") some quando a cena termina. Escolher ali "O
narrador" faz uma pergunta fora da história, como se pergunta a um mestre de jogo: o que um trecho
quis dizer, o que você poderia fazer, como uma regra funciona. Nada acontece na história.

As sugestões abaixo da caixa de texto são só sugestões. Você sempre pode escrever outra coisa.

**Quando um trecho não acerta.** Abaixo do turno mais recente, **Outra versão** conta tudo de novo:
os mesmos dados e os mesmos resultados, com outras palavras, pelo preço de mais uma resposta. Se
quiser, acrescente uma observação ("mais curto", "a Mira não riria aqui"). Toda narração fica
guardada, e as setas voltam a uma anterior sem custo.

**Mantendo os fatos em ordem.** Toque numa linha da história para **guardá-la como verdade**, ou para
dizer que **está errada** e o que é verdade no lugar. Ela fica no cartão da pessoa ou do lugar de que
trata (ou da história), e o narrador a respeita daí em diante. O que você guardou aparece nos
perfis, no códice e no diário, onde você pode deixar de lado. Quando uma linha está errada, você
também escolhe como a história segue: **Contar de novo com isto** (o turno mais recente, contado de
novo com a sua correção: os mesmos dados e resultados), **Corrigir e começar uma nova cena aqui** (um
turno anterior: a cena é registrada com a sua correção e uma nova começa no mesmo lugar, sem o trecho
errado), **Voltar para antes disto** ou **Seguir em frente**. O que você escreve também pode ser **uma
lei deste mundo**: ela exclui algo para todos, nunca cita ninguém, nem você, e nunca decide um dado. As
leis de uma história são só dela: as Configurações as mostram, e você pode mudá-las lá.

**Deixar o tempo passar.** Basta dizer na história: "acampamos aqui até o Tobin voltar", "espero a
tempestade passar". Um descanso de algumas horas simplesmente acontece. Para algo mais longo, o jogo
pergunta antes se deve deixar os dias passarem (essa pergunta não custa nada). O narrador então conta
o período, e o encerra antes se algo que a história já estabeleceu chegar mais cedo: uma semana de
espera com um dragão previsto para dois dias termina depois de dois dias. Não dá para esperar no meio
de uma luta, nem de algo em andamento.

## Como é contada

O jeito de o narrador escrever é seu para moldar: em **Aconselhar o narrador**, na tela do personagem,
quando a história começa (fechado até você abrir: uma história se joga bem sem isso); na tela de
criação do mundo, como o padrão de toda história começada nele; e nas Configurações de uma história
("Narrativa", "Tom e conteúdo"), a qualquer momento.

- **Estilo de escrita**: Simples, Claro ou Literário. Ou, em vez disso, **amostras de escrita**: até
  três trechos de que você gosta da voz, a página de um livro ou um trecho de uma história sua (toque
  nele, depois em **Mais**, **Usar como amostra de escrita**). O narrador toma a voz deles, as
  palavras, o ritmo e o humor, e nada mais: nenhuma das pessoas, dos lugares ou dos acontecimentos. A
  sua história continua na segunda pessoa e no presente, e continua dizendo com clareza o que
  aconteceu. As amostras de uma história dividem o espaço de uma amostra, 2.400 caracteres, então três
  custam por turno o mesmo que uma. Você guarda, muda e deixa amostras de lado em **Configurações,
  Amostras de escrita**, ou ao escolhê-las; elas ficam só neste aparelho (amostras feitas em outro
  aparelho ou em outro endereço não estão lá), trinta no máximo, e nunca num mundo que você
  compartilha; o arquivo de uma história leva as dela. As amostras deixam cada turno mais longo em mais
  ou menos o tamanho delas: lidas do cache no Claude, saem baratas lá, mas são pagas por inteiro na
  Venice e na NanoGPT. A tela diz quantos tokens.
- **Os seus desejos**, algumas linhas cada: **como é contada** ("fale sem rodeios, com a palavra de
  todo dia para as coisas") e **o que você quer da história** ("um mistério com reviravolta, e tempo
  para explorar"). As sugestões embaixo só preenchem as caixas. Os desejos moldam as palavras e o que o
  mundo traz à frente. Nunca mudam o que os dados decidem nem uma regra do jogo, e nada neles põe
  alguém com menos de 18 anos num romance. O que você quer da história também é lido quando um mundo é
  construído, quando um lugar é preenchido e para um começo do seu jeito.
- **Romance**, **violência** (leve, moderada ou explícita) e **o que deixar de fora**: o que a história
  nunca deve incluir, com as suas palavras.

Uma mudança numa história molda o que é escrito dali em diante, não o que já existe. Ela manda ao
narrador as instruções dele de novo, uma vez, a preço cheio, no turno seguinte, e não pode ser feita
enquanto um turno está em andamento. Com o Claude como narrador, as políticas de uso da Anthropic
valem, digam o que disserem estes campos.

## As regras em uma página

- **Cinco atributos**: Força, Habilidade, Resistência, Armadura, Poder de Fogo. Um teste rola um
  dado de seis faces contra o atributo adequado, um ponto mais fácil com a perícia certa, mais
  difícil para uma tarefa difícil. Um 6 sempre falha. Só se pede um teste quando há algo de verdade
  em jogo: ir até alguém, conversar, perguntar ou olhar em volta nunca pede, em estilo nenhum. O
  estilo História só testa nos momentos dramáticos; o Brutal testa todo risco de verdade.
- **Pontos de destino**, alguns por capítulo (nenhum no estilo Brutal). Com 0 pontos de vida, um põe
  você de pé. Antes de jogar o dado de um teste, **Crítico** gasta um no lugar: o teste dá certo do
  melhor jeito, e o turno é contado de novo, o que é um pedido a mais ao narrador. Numa luta, a gema
  ao lado de **Ataque** faz o seu próximo ataque tirar 6, sem custo a mais.
- **Pontos de vida e energia.** A energia paga as técnicas. O descanso recupera os dois.
- **As lutas** são jogadas rodada a rodada: atacar, defender, usar uma técnica ou um item, fugir ou
  se render. Os oponentes são descritos pelo quanto parecem feridos, nunca por um número. Com 0
  pontos de vida você escolhe: gastar um ponto de destino para se levantar, ou aceitar o que o estilo
  de mesa decidir. Ninguém fere você pela força fora de uma luta: quem não sabe lutar nunca fere, e
  qualquer outro que ataque você começa uma luta, que as regras decidem. O narrador sabe como você se
  sai contra lutadores fracos, capazes e perigosos.
  - **Todo golpe é uma luta.** Um chute, um empurrão, uma agarrada, um tiro, um poder que fere ou
    atrapalha alguém, um treino ou uma emboscada: a luta começa, com a ordem de ação rolada, e o que
    você digitou é o seu primeiro movimento nela. Se a história mostra alguém se preparando para
    lutar com você, a luta começa na sua próxima ação, seja ela qual for.
  - **Para que você luta** fica no painel da luta: *Sem matar* (o padrão) ou *Até a morte*. Quem você
    derruba fica desacordado ou se rende, vivo, e fica onde caiu, fora da luta; ou morre. Dá para
    trocar a qualquer momento, ou dizer ("quero ela viva").
  - **Render-se** encerra a luta, perdida, na hora: nunca um teste de morte, em nenhum estilo. Quem
    venceu leva o que veio buscar.
  - **Uma disputa** (uma luta de arena, um treino, um duelo até o primeiro sangue) vai até um dos lados
    se render: ninguém morre nela, e se você cai, perde a disputa, nada pior. Lutar para matar a rompe.
  - **Escondido**, o seu primeiro golpe acerta antes que alguém se mexa, se você chegar perto sem ser
    visto; é um golpe como outro qualquer, e a defesa é rolada como sempre. Visto antes, a luta começa
    como qualquer outra.
  - **Contada turno a turno.** A sua ação e a de todos os outros são um só pedido ao narrador, contado
    em partes curtas: o parágrafo de cada cartão aparece quando os dados dele caem, nunca antes.
  - **O que dura.** Uma guarda ou um ofuscamento em que você gasta um turno dura até o fim da luta
    (dois do mesmo tipo não se somam: vale o mais forte). Atordoar custa ao alvo a próxima ação, e até
    lá só a Armadura o defende. **Defender** ainda dura até o seu próximo turno.
  - **Técnicas** suas, em **Técnicas** ao lado de Ataque: os seus ataques especiais, e o que as suas
    vantagens dão: vários golpes ou tiros num turno (Ataque Múltiplo, Tiro Múltiplo, 1 de energia
    cada), paralisar alguém (Paralisia, 2 de energia ou mais: um turno para cada), e um turno gasto se
    concentrando, exposto a qualquer golpe, que rende no seu próximo turno se nada ferir você antes:
    +2 numa característica pela luta (Poder Oculto), um tiro com o Poder de Fogo em dobro (Tiro
    Carregável), ou todos os pontos de vida de volta perto da morte (Energia Extra). Outras funcionam
    sozinhas: Regeneração, Resistência à Magia, Aparência Inofensiva (um primeiro golpe de graça contra
    quem nunca lutou com você), Imortal (a morte é só uma derrota). As desvantagens também pesam: Fúria
    (ferido, você pode perder a cabeça e só atacar), Ponto Fraco, Munição Limitada, Poder Vingativo,
    Atormentado, Cego.
- **Perigos.** Um teste contra algo que pode ferir você por si só, uma queda, fogo, uma armadilha ou
  veneno, custa pontos de vida quando dá errado: um dado, ou três para algo grave, menos a sua
  Armadura quando você se esquivava ou forçava passagem, metade no estilo História. Um perigo nunca
  tira o seu último ponto de vida. Quando nenhum dado salvaria, o jogo pergunta antes de você tentar.
- **Estilo de mesa**, escolhido para cada história: História (ninguém morre pelos dados), Aventura
  (o perigo é real, abrandado uma vez por capítulo), Brutal (o que os dados disserem vale; voltar
  atrás continua aí, se você quiser usar).
- **Poderes**, definidos pelo mundo: nenhum; Foco (seis caminhos, técnicas aprendidas uma a uma, com
  quem as ensina ou ousando tentar); Extremo (escolas inteiras de poder, amplas e caras); ou Dom (um
  poder só seu, descrito com as suas palavras). Um mundo de caminhos ou de escolas dá a eles nomes
  próprios, renomeia cada técnica para combinar, e tem algumas técnicas que nenhum outro mundo tem:
  elas vêm marcadas "Deste mundo" nas telas do personagem.
- **Um poder só seu**, num mundo de Dom. Diga o que ele é ao descrever o seu personagem ("comi uma
  fruta que deixou o meu corpo de borracha") e o construtor o propõe: um nome, o que ele abrange, o
  limite dele, um nível e algumas técnicas. O que ele faz o tempo todo é simplesmente verdade na
  história. Uma **técnica** é sua para usar quando quiser, gastando energia. Qualquer outra coisa
  que o seu poder possa fazer, você tenta: escreva o que faz, e isso custa um pouco mais de energia
  e um teste de Habilidade, sem ir além do nível. Quando dá certo, dá para guardar como técnica nova
  na tela Personagem, com o nome que você escolher. Algumas das pessoas que você encontra têm um
  poder próprio, e o usam numa luta.
- **Mais poderes, num mundo de Dom.** Você pode ter até quatro. Há várias maneiras de ganhar um:
  - Uma **disciplina** do mundo (uma arte treinada que muitos compartilham) é ensinada por quem a
    pratica, quando essa pessoa confia em você, e depois aprendida por 10 de experiência. Uma que
    não se ensina pode despertar depois que você for derrubado numa luta.
  - Um **item de poder** é encontrado na história, de graça. Um que você come dá o poder dele a você
    para sempre (um por pessoa). Um que você carrega empresta o poder dele enquanto estiver com
    você.
  - Se o seu poder copia ou toma, você pode assumir o poder de alguém até o fim da cena.

  Cuidado com quem sela o seu poder por um turno. E cuidado com um ladrão: se ele vencer você, toma
  o seu poder até você vencê-lo de volta, ou até ele morrer.
- **Uma proteção.** Um poder só seu pode ser uma proteção ("o meu corpo vira fumaça", "nenhuma lâmina
  me corta"). A partir do nível 2, golpes e armas comuns não fazem nada a você, a não ser de quem
  pratica o que a atravessa, uma das disciplinas do mundo, escolhida com o poder; sem nada escolhido,
  fazem metade do dano. Poderes sempre atravessam, e enquanto o seu poder está selado, tudo o mais
  também.
- **Escalas de poder**, num mundo de deuses, kaijus, mechas ou de um sobre-humano entre pessoas
  comuns: Pequena, Comum, Sobre-humana, Titânica e Divina, cada uma dez vezes a anterior. Contra alguém
  uma escala abaixo, os seus golpes fazem dez vezes o dano e os dele fazem a você um décimo, e uma
  escala mais alta sempre faz algum dano passar. Uma luta contra alguém de escala mais alta é lutada
  como qualquer outra, e pode acabar muito mal: quando você não pode vencê-la, o jogo avisa e você age
  primeiro, livre para lutar, fugir ou se render antes do primeiro golpe. Uma disputa de força ou de
  resistência que não é um golpe (segurar uma porta, queda de braço) contra alguém de outra escala não
  precisa de dado: a escala mais alta vence, e o seu estilo de mesa abranda uma derrota como abranda
  qualquer teste que nenhum dado salvaria. Você escolhe a escala do seu herói na tela do personagem,
  sem custo, até o que o mundo permite, e a tela Personagem a mostra. Um mundo construído para isso já
  tem escalas; qualquer mundo pode recebê-las no cartão dele em Mundos, para as histórias começadas
  depois.
- **Dinheiro** é do mundo: cada mundo dá nome ao seu (pode ter vários, ou nenhum). Diga na
  história o que você compra, vende, dá ou troca; o preço é definido pelas regras a partir do que
  algo assim costuma custar. Amigos cobram menos, e pechinchar (um teste) pode baixar o preço. O que
  você encontra ou ganha vai para a sua bolsa e a sua mochila.
- **Esforços que se somam.** Uma perseguição, uma busca, um assalto ou um debate pedem vários
  testes: sucessos suficientes vencem, falhas demais perdem. Uma faixa acima da caixa de texto
  mostra até onde chegou.
- **Experiência** vem ao fim de cada cena. Dez pontos aumentam um atributo, um caminho, um ataque especial ou o nível do
  seu poder; um ponto, e um teste, aprendem uma técnica que alguém mostrou a você; um ponto guarda
  um uso novo do seu poder como técnica.

## Pessoas

Cada pessoa que você encontra tem um **vínculo** com você, de 0 a 100, em cinco estágios: Conhecido,
Amigável, De confiança, Próximo, Devotado.

- O vínculo cresce com atos que importam para aquela pessoa, e mais ainda quando tocam em algo que
  ela valoriza. Gentilezas somam pouco e têm um teto por dia.
- Cada estágio novo traz um **momento** com a pessoa: dê a ela um tempo tranquilo na história e ele
  acontece.
- Quem considera você **De confiança** viaja com você, se você pedir e houver lugar no grupo. Um
  companheiro fica para trás quando você pede, e volta quando é chamado.
- Quem é **Próximo** de você pode pedir a sua ajuda com algo que é só dele. Isso vira uma trama no
  seu diário.
- Uma traição ou uma promessa quebrada deixa uma **mágoa**: o vínculo cresce pela metade até você
  fazer por aquela pessoa algo que importe. Um companheiro magoado, que já não seja Amigável, vai
  embora.
- As pessoas se lembram do que você fez na frente delas, e do que lhes contaram. Um segredo está
  seguro com um amigo; quem não é seu amigo conta para quem estiver por perto. Peça a alguém que
  lembre de algo ("lembre a senha: lanterna azul") e a pessoa guarda isso; pergunte depois.
- **O que você veste.** Troque de roupa para o baile, vista uma armadura ou um disfarce, e a partir da
  cena seguinte o narrador sabe que você está assim, e o mesmo vale para os companheiros. A tela do
  personagem e um perfil dizem o que a pessoa está vestindo agora; **De volta às roupas de sempre**
  desfaz isso.

## Como as pessoas são

Um perfil diz a idade, a altura e o físico de alguém, até onde se sabe, numa linha só
("16 anos · 1,62 m · esguio"), acima da aparência. Depois que você conhece a pessoa, a
personalidade dela começa pelo temperamento: até quatro palavras ou expressões curtas que quem a
conhece usaria ("Orgulhoso, distante, ri fácil."). O construtor de mundos escreve tudo isso para as pessoas que
cria.

As idades são guardadas como números, não como palavras, e avançam com a história: um ano no tempo
da história deixa todos um ano mais velhos, cada um no seu próprio aniversário. Os mortos ficam com a
idade que tinham ao morrer. O narrador recebe a idade, a altura e o físico como fatos: nada que
você guarde como verdade, nenhuma correção e nenhuma observação os muda. Numa história, só o lápis
os muda.

**O lápis.** No perfil de qualquer pessoa que você já conheceu, o lápis permite descrevê-la com as
suas palavras: o que se vê dela de relance; a idade, a altura e o físico; a aparência completa
(também a partir de uma imagem); quem ela é; e o temperamento. Escreva a altura em centímetros (162)
ou em metros (1,62). Palavras deixadas em branco (a aparência, quem a pessoa é) não mudam aquela
parte. Apagar a altura, o
físico ou o temperamento remove essa parte, mas uma idade conhecida pode ser mudada, não apagada.
Alguém a quem a história nunca deu uma idade pode receber uma aqui. Na tela Personagem, o lápis ao
lado do seu nome faz o mesmo por você: a sua aparência, e a sua idade, altura e físico. Não a sua
personalidade, que é você quem interpreta, nem a partir de uma imagem. O narrador segue as novas
palavras a partir da sua próxima ação.

**Menores de 18 anos.** Quando o jogo sabe a idade de alguém, estas regras valem em qualquer mundo,
sejam quais forem os seus costumes, e em qualquer serviço:

- Ninguém com menos de 18 anos é amor de ninguém: um vínculo assim é de amizade, e aparece como tal.
- Se o seu personagem tem menos de 18 anos, a história não tem romance, e todo amor nela vira
  amizade. Você é avisado disso antes de a história começar, e as configurações da história dizem
  por quê. O mesmo acontece se depois você deixar o seu personagem com menos de 18 anos.
- Uma idade abaixo de 18 anos não pode ser aumentada: ela avança com a história (voltar a história
  para antes de uma mudança desfaz a mudança, como desfaz qualquer outra). Qualquer idade pode ser
  diminuída. Se você der uma idade abaixo de 18 anos a quem não tinha nenhuma, ou baixar uma idade
  para menos de 18, um aviso abaixo do campo Idade pede que você confira antes. Enquanto você cria
  o seu personagem, a idade dele é escolha sua.
- Uma imagem é julgada pela idade que a resposta diz que a pessoa aparenta: a idade dada na linha
  da idade, sempre entendida da forma que dá menos idade ("uns 16" é 16, "18, talvez 16" é 16,
  "ainda não tem 18" é 17), e qualquer número abaixo de 18 nessa linha, a não ser que esteja
  contando coisas ("16, com tranças" conta como idade; "3 cicatrizes" não). Uma idade de 18 só vale
  como a de um adulto quando escrita sem rodeios ("18", "Idade aparente: 18", "18-20"): "uns 18",
  "18 ± 2", "18?" ou "18, segundo ela" podem ser de alguém com menos de 18, e também um 18 cujas
  palavras chamem a pessoa de adolescente. Se nenhuma idade for lida, as palavras também contam: se
  chamam a pessoa de criança ou adolescente, ou dão uma idade abaixo de 18 em anos ("de 16 anos").
  Uma criança no colo de alguém, ou um filho adolescente, não é a pessoa. Uma imagem que parece
  mostrar alguém com menos de 18 anos é recusada para quem tem 18 anos ou mais. Até outra imagem
  substituir as palavras dela, ou você reescrever com as suas palavras a maior parte tanto do que se
  vê da pessoa de relance quanto da aparência completa, sem chamá-la de criança ou adolescente,
  essas palavras não podem ser guardadas com uma idade de 18 anos ou mais, e quem não tem idade
  precisa receber uma antes. Quando a idade está em branco, a imagem a preenche com a idade
  aparente, quando a resposta dá uma e a imagem não parece mostrar alguém com menos de 18 numa idade
  de adulto, e você pode mudá-la.
- O construtor de mundos não põe ninguém com menos de 18 anos num romance: um amor que ele escreve
  vira amizade, a não ser que ele dê a idade da pessoa como 18 anos ou mais, sem rodeios (uma idade
  incerta de 18 ou 19, como "uns 18" ou "19, mas pode ser mais nova", é tratada como desconhecida).
  O narrador é avisado de que nada romântico ou sexual jamais envolve alguém com menos de 18 anos, ou
  alguém que pareça ou seja descrito como criança ou adolescente, seja qual for a idade dada para
  essa pessoa.

Alguém de quem o jogo não sabe a idade, como todos numa história guardada antes de o jogo dar idade às
pessoas, fica protegido apenas pelas instruções do narrador, pela regra do construtor de mundos e
pela regra das imagens, até você dar uma idade a essa pessoa com o lápis; então estas regras passam
a valer na hora, mas palavras guardadas antes não são conferidas de novo.

## O mundo segue

O mundo em que você joga tem coisas em movimento: uma conspiração, um recrutamento forçado, algo que
desperta sob a colina. Elas avançam, estágio por estágio, quer você olhe ou não, e você fica sabendo
delas pelo que se comenta nas cidades. O que você faz pode atrasá-las ou acabar com elas. Situações
que você deixa para trás se resolvem sozinhas, primeiro a que ficou mais tempo esquecida, e as pessoas
de onde aconteceu comentam como acabou. As pessoas partem, se mudam e morrem.

Tramas e situações são ofertas, não ordens. Se você se afasta de uma, a história vai com você: ninguém
fica lembrando você dela. Só pressiona o que é urgente: um perigo diante de você, uma luta, algo em
andamento, uma promessa para hoje à noite ou amanhã, algo que as pessoas de onde você está dizem estar
prestes a acontecer, ou uma história que começa numa emergência.

## Como uma história termina

Ao começar uma história você escolhe: **com um final** (curta, média ou longa: cerca de três, seis
ou dez capítulos) ou uma que **continua sempre**, enquanto você jogar. Uma história com final
caminha para um capítulo final; quando ele acaba, um epílogo (escrito quando você pedir, uma vez)
conta o que foi feito de todos. Depois você pode continuar numa nova temporada, ou começar um novo
herói no mesmo mundo, onde o anterior é lembrado. Qualquer história pode ser salva como **livro**:
uma página para ler ou imprimir, no diário ou na lista de histórias.

## Voltar na história

Em qualquer estilo você pode voltar a história: para antes de qualquer trecho na página da história
(toque nele, depois em **Mais**, **Voltar para antes disto**), ou ao início de uma cena anterior
(Diário, "Voltar até aqui"). A história segue dali como se os turnos seguintes não tivessem
acontecido: o que foi feito, o que foi gasto dentro da história, o que as pessoas sabem. O que você
fez entre os turnos logo antes daquele turno (um fato guardado, experiência gasta) continua. Os mesmos
dados voltam, então voltar nunca compra uma rolagem nova, e as palavras que você digitou para o
primeiro turno desfeito esperam na caixa. Até o seu próximo turno, **Desfazer a volta** põe tudo de
volta como estava. O dinheiro já pago pelos turnos seguintes não volta. No estilo Brutal também: é
melhor um atalho que você escolhe não usar do que uma história de que você não gostou.

## Os seus dados

- Histórias e mundos ficam guardados no armazenamento do navegador, neste aparelho. **Exporte** os
  que importam para você (Configurações, "Seus dados"): um navegador pode limpar o armazenamento
  quando o aparelho fica sem espaço.
- Uma história exportada é um arquivo só. Importe-o em outro aparelho para continuar por lá. As suas
  chaves nunca vão no arquivo.
- Um mundo também pode ser exportado e compartilhado. Começar uma história copia o mundo, de modo
  que duas histórias no mesmo mundo não interferem uma na outra.

## Instalar

Bitor Quest é uma página que pode ser instalada como um aplicativo: Configurações, "Sobre",
**Instalar**; ou o menu do navegador ("Instalar", "Adicionar à tela inicial"). No iPhone ou iPad:
Safari, Compartilhar, "Adicionar à Tela de Início". Instalado, ele abre em uma janela própria e sem
conexão com a internet. Jogar continua precisando de conexão.

## Duas línguas

A interface está em inglês ou em português (Configurações, "Aparência", Idioma; ou o seletor na tela de boas-vindas). Uma história é contada na
língua escolhida quando o mundo dela foi construído, seja qual for a língua da interface.
