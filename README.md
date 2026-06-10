# HTMLCraft

Clone de Minecraft que roda 100% no navegador. Sem build, sem dependências
instaladas — JavaScript puro (ES Modules) + Three.js via CDN, com texturas
procedurais geradas em canvas (nenhum asset externo).

## Como rodar

```bash
cd HTMLCraft
npm start          # ou: python3 -m http.server 8080
# abrir http://localhost:8080
```

> Precisa de internet no navegador para o CDN do Three.js (importmap no
> `index.html`). Não funciona abrindo o arquivo direto (`file://`) por causa
> dos ES Modules — sempre sirva por HTTP.

## Funcionalidades atuais

| Sistema | Estado |
|---|---|
| Terreno procedural por seed (montanhas, planícies, lagos, árvores, minérios) | ✅ |
| Bioma de deserto (areia/arenito, sem árvores, ~15% do mundo) | ✅ |
| 29 blocos com texturas procedurais | ✅ |
| Criativo (voo, paleta infinita) e Sobrevivência | ✅ |
| Quebra progressiva por dureza + ferramentas (madeira→diamante) | ✅ |
| Inventário com stacks de 64, craft 2×2 e mesa de trabalho 3×3 | ✅ |
| Fornalha funcional (fundição com combustível, roda em background) | ✅ |
| Ciclo dia/noite (10 min) com sol, lua e escurecimento | ✅ |
| Mobs: porco, vaca, ovelha, galinha + zumbi e aranha à noite | ✅ |
| Vida, dano de queda, combate com espadas, tela de morte | ✅ |
| Armaduras (couro/ferro/ouro/diamante × 4 peças) com redução de dano | ✅ |
| Mão em primeira pessoa com item 3D, soco animado e balanço ao andar | ✅ |
| Comidas curam (clique direito); assar na fornalha cura mais | ✅ |
| Pederneira e Ferro acende fogo (queima jogador e mobs) | ✅ |
| Cama craftável (3 lãs + 3 tábuas) pula a noite | ✅ |
| Limite de stack por item (ferramentas/espadas/armaduras = 1) | ✅ |
| Ovos de spawn no criativo | ✅ |
| Paleta criativa dinâmica (todo bloco/item registrado aparece) + tooltip | ✅ |
| 3 slots de save em localStorage com migração de versão | ✅ |

---

## Arquitetura

### Mapa de módulos

```
index.html        UI estática (menu, HUD, inventário, pausa, morte) + CSS + importmap
js/
├── noise.js      RNG com seed: hashSeed, mulberry32, hash2/hash3, ValueNoise2D (fBM)
├── blocks.js     Classe Block + subclasses + registry + atlas de texturas
├── items.js      Itens puros, ferramentas, receitas, fundição, dano, stacks
├── world.js      Chunks, geração de terreno, edições (diffs), fornalhas
├── renderer.js   ChunkRenderer: malhas Three.js por chunk, culling de faces
├── player.js     Física do jogador, colisão AABB, vida, dano de queda
├── interaction.js Raycast DDA, quebrar (instantâneo/progressivo), colocar
├── inventory.js  UI do inventário: hotbar, cursor de stacks, craft, fornalha
├── entities.js   Mobs: specs, física, IA, spawning, ray-AABB (SEM Three.js)
├── mobRender.js  Modelos voxel dos mobs (caixas) + animação de pernas
├── hand.js       Mão em primeira pessoa (cena overlay, item 3D, animações)
├── save.js       3 slots em localStorage, serialização, migração de versões
└── main.js       Cola tudo: estado global, loop, eventos, dia/noite, combate
```

### Regra de ouro das dependências

```
noise ← blocks ← items ← entities
              ↖ world  ↙
        (sem ciclos: items configura drops de minérios em blocks
         no fim do arquivo, nunca o contrário)
```

- **Módulos de lógica** (`noise`, `blocks`*, `items`*, `world`, `player`,
  `interaction`, `entities`, `save`) não tocam em DOM nem Three.js no
  top-level → são testáveis em Node.
  \* `blocks.js`/`items.js` só usam canvas dentro de funções (`buildAtlas`,
  `paint`), nunca na carga do módulo.
- **Módulos de apresentação** (`renderer`, `inventory`, `mobRender`, `main`)
  podem importar Three.js e mexer no DOM.

### Conceitos centrais

**Grade universal.** Todo bloco ocupa uma célula inteira `(x, y, z) ∈ ℤ³`.
Mundo dividido em chunks de `16×64×16` (`CHUNK`, `HEIGHT` em `world.js`),
armazenados como `Uint8Array`. Nível do mar: `SEA_LEVEL = 22`.

**Espaço de IDs.** Um único espaço numérico para tudo que cabe num slot:

| Faixa | Uso | Onde definir |
|---|---|---|
| `0` | Ar | — |
| `1–99` | Blocos (colocáveis no mundo) | `ID` em `blocks.js` |
| `100–139` | Itens puros (graveto, barras, ferramentas, drops) | `ITEM_ID` em `items.js` |
| `140–149` | Ovos de spawn | `ITEM_ID` em `items.js` |
| `150–165` | Armaduras (4 materiais × 4 peças) | `ITEM_ID` em `items.js` |

`isBlockId(id)` (= `id < 100`) decide se algo pode ser colocado no mundo.
**IDs são gravados nos saves — nunca renumere um id existente**, apenas
adicione novos.

**Terreno determinístico.** `World.terrainHeight(x, z)` é função pura de
`(x, z, seed)` — qualquer chunk pode ser gerado em qualquer ordem com o mesmo
resultado. Decisões pontuais (árvores, minérios) usam `hash2/hash3` das
coordenadas do mundo, nunca `Math.random()`.

**Saves são diffs.** O save não guarda o mundo inteiro: guarda a seed + o
mapa `world.edits` (`"x,y,z" → id`) com o que o jogador mudou. Ao carregar,
as edições são reaplicadas sobre o terreno regenerado (`applyEdits`).

**Atlas de texturas.** `buildAtlas()` desenha cada bloco em um canvas: 1
linha por id, 3 colunas (topo / lado / base, 16×16 px cada). O `rng`
passado a `paintFace` é semeado por `(id, face)` → texturas idênticas a cada
load. UVs calculadas por `faceUV(blockId, face, rows)`.

**Renderização de chunks.** Por chunk, duas malhas: opaca e translúcida
(água/vidro). Só desenha faces visíveis (`faceVisible`: vizinho é ar ou
transparente de id diferente). Sombreamento direcional fixo baked em vertex
colors (topo 1.0, lados 0.66–0.86, base 0.5). Não há motor de luz — o ciclo
dia/noite multiplica `material.color` global das malhas.

**Bloco interativo = "block entity".** Padrão usado pela fornalha:
estado extra fica em `world.furnaces` (`Map "x,y,z" → estado`), criado sob
demanda (`furnaceAt` em `main.js`), atualizado a cada frame no loop
(`tickFurnace`), removido/devolvido ao quebrar (`onBlockBroken`) e
serializado no save. Replique esse padrão para baú, plantação, etc.

### Fluxo do loop principal (`main.js`)

```
requestAnimationFrame →
  1. player.update(dt)                (física, vida, queda)
  2. avança game.time → daylight()    (céu, névoa, brightness, sol/lua)
  3. entities.update(...)             (IA, ataques ao jogador, spawn/despawn)
  4. mobRenderer.sync(...)            (cria/move/remove modelos)
  5. tickFurnace em todas as fornalhas
  6. quebra progressiva (se botão esquerdo segurado)
  7. visuais de mira (contorno, overlay de quebra, barra)
  8. checkHealth()                    (flash, corações, tela de morte)
  9. chunkRenderer.updateAround(...)  (gera/descarrega chunks, 2 por frame)
 10. câmera ← olho do jogador; autosave a cada 10s; render
```

### Formato do save (v4)

`localStorage["htmlcraft_save_0..2"]`:

```js
{
  version: 4, seed, mode: 'creative'|'survival', savedAt,
  edits:    [[x, y, z, id], ...],          // diff do terreno
  player:   { x, y, z, yaw, pitch, flying, health },
  inventory:{ slots: [[id, count] | 0, ×36],
              armor: [[id, count] | 0, ×4],   // cabeça, peito, pernas, pés
              selected },
  time:     0..600,                         // hora do dia
  furnaces: [[ "x,y,z", [in, fuel, out], progress, burn, burnTotal ], ...],
  entities: [[ type, x, y, z, health ], ...],
}
```

**Versionamento:** toda mudança de formato exige (1) `version` incrementado
em `saveGame` e (2) um passo novo na cadeia de `migrate()` em `save.js`
(v1→v2→v3→...). Campos novos devem ganhar default na migração — nunca
quebre um save antigo.

---

## Guias: como adicionar conteúdo

### Bloco novo (o caso mais comum)

1. Adicione o id em `ID` (`blocks.js`), usando o próximo número livre < 100.
2. Registre no fim de `blocks.js`:

```js
registry.register(new Block({
  id: ID.MEU_BLOCO, name: 'Meu Bloco',
  color: [r, g, b],          // topColor / bottomColor opcionais
  hardness: 3,               // segundos para quebrar com a mão
  tool: 'pickaxe',           // 'pickaxe' | 'axe' | 'shovel' | null
  // drops: [[ID.OUTRO, 1]], // default: dropa a si mesmo; [] = nada
  // transparent: true, opacity: 0.5, solid: false, noiseAmount: 25,
}));
```

Drops probabilísticos: sobrescreva `rollDrops()` no fim de `items.js`
(padrão do cascalho → 10% sílex), nunca em `blocks.js`, para não criar
import circular com `ITEM_ID`.

Pronto: ele já aparece na paleta do criativo, ganha textura (cor base +
ruído), entra no atlas, colide, quebra e salva. **Nada mais é necessário.**

3. *(Opcional)* Textura especial: crie uma subclasse com `paintFace(ctx, px,
   py, face, rng)` — veja `GrassBlock`, `LogBlock`, `FurnaceBlock` como
   referência. Desenhe sempre dentro do tile de 16×16 em `(px, py)` e use o
   `rng` recebido (nunca `Math.random()`) para a textura ser determinística.

> ⚠️ **Pegadinha de alfa:** `putImageData` sobrescreve o alfa. Pixel com
> alfa 0 vira furo no bloco (o material opaco usa `alphaTest`). Para editar
> uma textura já pintada, leia antes com `getImageData` (veja `GrassBlock`).

4. *(Opcional)* Receita de craft / fundição: ver seções abaixo.

### Item novo (não-colocável)

Em `items.js`:

```js
// 1. id em ITEM_ID (100+, nunca reutilize número)
// 2. registro:
reg(new Item({
  id: ITEM_ID.MEU_ITEM, name: 'Meu Item',
  paint: (ctx) => { /* pixel art 16x16 com fillRect */ },
  // tool: 'pickaxe', speed: 12,        → ferramenta
  // damage: 6,                         → arma
  // egg: 'zombie',                     → ovo de spawn
  // armor: 'chest', defense: 6,        → peça de armadura
  // food: 8,                           → comida (PV ao comer; tooltip mostra ♥)
  // stack: 1,                          → limite por slot (default 64)
  // inCreative: false,                 → esconde da paleta (default: aparece)
}));
```

Todo item registrado **aparece automaticamente na paleta do criativo** com
tooltip do nome — não há lista manual para atualizar. Conjuntos completos
(ferramentas+espada ou 4 peças de armadura) de um material novo: uma linha
em `TOOL_SETS` / `ARMOR_SETS` gera itens e receitas.

Ícone: a função `paint` desenha num canvas 16×16 (escalado com
`image-rendering: pixelated`). Reuse os painters genéricos (`paintIngot`,
`paintLump`, `paintGem`, `paintMeat`...) quando der.

### Receita de craft

Em `RECIPES` (`items.js`):

```js
// com forma (posição importa; espelho horizontal é automático):
{ shape: [[ID.PLANKS, ID.PLANKS], [_, ITEM_ID.STICK]], result: [ID.X, 1] },
// sem forma (qualquer posição):
{ shapeless: [ID.LOG], result: [ID.PLANKS, 4] },
```

Receitas maiores que 2×2 só funcionam na mesa de trabalho automaticamente
(não cabem na grade do inventário). Ferramentas/espadas de um material novo:
adicione uma linha em `TOOL_SETS` e tudo (itens + 4 receitas) é gerado.

### Fundição e combustível

```js
SMELTING[ID.ENTRADA] = [ID_OU_ITEM_SAIDA, quantidade];  // 10s por item (SMELT_TIME)
FUEL_TIME[ID.MEU_COMBUSTIVEL] = 40;                     // segundos de queima
```

### Mob novo

1. **Spec** em `MOB_TYPES` (`entities.js`) — só dados, sem Three.js:

```js
lobo: { name: 'Lobo', w: 0.7, h: 0.9, health: 8, speed: 2.0,
        hostile: false, drops: [[ITEM_ID.COURO, 0, 1]] },
// hostile: true exige também damage: N
```

2. **Modelo** em `MODELS` (`mobRender.js`): lista de caixas
   `{ s:[w,h,d], p:[x,y,z], c: cor, leg: true, pivotY, phase }`.
   O modelo olha para **-Z** com os pés em y=0. Quadrúpedes: use o helper
   `quadruped({...})`. Partes com `leg: true` balançam ao andar.
3. **Ovo de spawn**: uma linha no array `EGGS` (`items.js`).
4. **Spawn natural**: inclua o tipo nas listas de `trySpawn`
   (`entities.js`) — pacíficos exigem grama; hostis só spawnam com
   `daylight < 0.25` e somem com `> 0.6`.

Comportamentos novos (fugir ao apanhar, atirar projétil...): hoje a IA mora
em `Mob.update`. Para variar por tipo, crie subclasses de `Mob` e instancie
por tipo em `EntityManager.spawn` — o resto (física, dano, render) já é
genérico.

### Bloco interativo (estilo fornalha/baú)

Checklist do padrão block-entity:

1. Bloco registrado em `blocks.js` (ver acima).
2. Estado em um `Map` no `World` (ex.: `world.chests`), com factory no
   módulo de lógica (ex.: `newChest()` em `items.js`).
3. Em `main.js`:
   - clique direito no bloco → abre a UI (`mousedown`, junto da mesa/fornalha);
   - se precisa de tempo: tick no loop (passo 5);
   - `onBlockBroken`: devolver conteúdo e deletar do Map.
4. UI: seção nova no painel do inventário (`index.html`) + visibilidade em
   `Inventory.openUI` + slots ligados com `clickArray` (a mecânica de
   cursor/stacks já é genérica — fornalha usou só `clickArray` + 1 método).
5. Save: serializar o Map em `saveGame`, restaurar em `startGame`,
   **bump de versão + migração**.

### Mexer na geração de terreno

Tudo em `world.js`:

- **Relevo**: `terrainHeight` — três camadas de ruído (base, máscara
  continental, picos). Ajuste os limiares da máscara (`> 0.62` montanha,
  `< 0.34` depressão) e amplitudes.
- **Biomas**: padrão do deserto — ruído próprio (`isDesert`) decide o bioma
  por coluna; `generateChunk` troca as camadas de superfície e `plantTrees`
  pula a vegetação. Calibre limiar/escala medindo a % média em várias seeds
  (a variância entre seeds é grande).
- **Camadas/minérios**: `generateChunk` / `oreAt` (chances por profundidade).
- **Estruturas**: siga o padrão de `plantTrees` — decisão via
  `hash2(wx, wz, seed)` e estrutura contida no chunk (tronco plantado a ≥2
  blocos da borda para a copa não vazar). Estruturas maiores que um chunk
  exigiriam geração em duas passadas (ainda não implementado).

> ⚠️ Mudar a geração altera o terreno de mundos salvos (a seed produz outro
> relevo) — as edições do jogador são reaplicadas por coordenada e podem
> ficar flutuando. Para mudanças grandes, considere gravar uma
> `genVersion` no save.

---

## Convenções e pegadinhas

- **PT-BR** em nomes visíveis, comentários e UI.
- Comentários explicam *o porquê* / restrições, não o óbvio.
- `Math.random()` é proibido em geração de mundo (quebra o determinismo da
  seed); em gameplay efêmero (IA, drops) é permitido.
- Edição de bloco em borda de chunk: `rebuildAt` já reconstrói os vizinhos —
  use-o sempre em vez de `buildChunkMesh` direto.
- O `WebGLRenderer` é criado **uma vez** e reutilizado entre partidas
  (recriar no mesmo canvas quebra o contexto). Cena, materiais e malhas são
  por partida — sempre `dispose()` no `quitToMenu`.
- `transMat` tem `depthWrite: false` (água/vidro); blocos com `opacity < 1`
  vão para a malha translúcida automaticamente.
- Física usa passos de ≤ 0.5 bloco por eixo (`moveAxis`) — não aumentar, ou
  entidades atravessam parede em quedas rápidas.
- O loop de quebra segura referência por **posição** do bloco; mirar em
  outro bloco zera o progresso (comportamento esperado).
- Inventário: a grade de craft devolve itens ao fechar; a fornalha **não**
  (o conteúdo pertence ao bloco no mundo).

## Como testar

Sem framework — validação em duas camadas:

```bash
# 1. Sintaxe de todos os módulos (node --check exige extensão .mjs):
for f in js/*.js; do cp "$f" "/tmp/$(basename "$f" .js).mjs"; done
for f in /tmp/*.mjs; do node --check "$f" && echo "OK: $f"; done

# 2. Lógica pura direto em Node (módulos sem DOM/Three.js):
node --input-type=module << 'EOF'
import { World } from './js/world.js';
import { matchRecipe } from './js/items.js';
// ... asserts com console.log
EOF
```

Testáveis em Node: `noise`, `blocks` (registry/drops), `items` (receitas,
fundição, stacks), `world`, `player`, `interaction` (com renderer fake
`{ rebuildAt(){} }`), `entities`, `save` (com stub de `localStorage`).
**Não testáveis** sem navegador: `renderer`, `inventory`, `mobRender`,
`main` — esses, teste manualmente no navegador (console aberto).

Antes de dar por pronto: rodar sintaxe + testes de lógica + um smoke test
no navegador (criar mundo, quebrar/colocar, craftar, salvar, recarregar).

## Ideias para próximas atualizações

Em ordem aproximada de esforço:

- **Fácil**: mais blocos/receitas, mais fundições, balanceamento
  (`MOB_TYPES`, durezas), biomas por cor (variar `topColor` da grama com
  ruído), sons (Web Audio), mais mobs reaproveitando a IA atual.
- **Médio**: fome (barra + comida consumível — itens de comida já existem),
  durabilidade de ferramentas (campo extra no stack: `{id, count, dur}` —
  exige bump no save), itens dropados no chão como entidades, baú (padrão
  block-entity pronto), cama para pular a noite, esqueleto com flecha
  (projétil = entidade sem gravidade), água com fluxo simples.
- **Grande**: cavernas (ruído 3D em `generateChunk`), motor de luz por
  propagação (tochas), greedy meshing / geração de chunks em Web Worker
  (performance), nether/portais, multiplayer (WebRTC/WebSocket — exige
  separar simulação de render, o que a arquitetura atual já encaminha).

---

*Gerado durante o desenvolvimento com Claude Code. Mantenha este README
atualizado a cada sistema novo — principalmente as tabelas de IDs e o
formato do save.*
