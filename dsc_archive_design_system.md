---
name: "Cyber-shot Raiz 2007"
description: "Sistema de design escuro, cru e nostálgico inspirado em diretórios de câmera digital dos anos 2000 e folhas de contato de laboratório para exibir fotos da Sony Cyber-shot."
---

## Overview

O **Cyber-shot Raiz 2007** rejeita qualquer aparência de interface SaaS moderna, cartões polidos ou botões arredondados. A experiência abre diretamente como um índice de pastas de câmera (`~/cybershot/100MSDCF`) combinado a uma mesa de luz escura e limpa, onde as fotografias são o foco absoluto. O visual evoca os visores digitais de matriz pontilhada dos anos 2000 e impressões em quarto escuro, com tipografia retro-digital (`DotGothic16` + `IBM Plex Mono`), filetes finos de `1px`, carimbos de data em laranja queimado (`'07 10 14`) e legendas secas abaixo de cada quadro.

## Colors

Paleta escura de alto contraste baseada em carvão fosco (`#131413`) e papel fotográfico escuro (`#1A1B19`), evitando preto puro `#000000` em áreas de leitura para não gerar halação. O laranja de carimbo digital (`#E06D3B`) funciona exclusivamente como sinalizador de aba ativa, pasta selecionada e carimbo de data sobre as imagens.

- **Ground & Surfaces:** `#131413` para o fundo principal, `#1A1B19` para o visor/modal de inspeção e `#0E0F0E` para o fundo interno dos quadros de imagem.
- **Ink & Hierarchy:** `#DFDCD2` (papel envelhecido) para texto principal e `#8E8D86` para metadados EXIF, nomes de arquivo e notas secundárias.
- **Accent (Stamp):** `#E06D3B` para links ativos, pasta selecionada e carimbo de data no canto das fotos.

```yaml
colors:
  accent: "#E06D3B"
  dark:
    primary: "#E06D3B"
    on-primary: "#131413"
    surface: "#131413"
    surface-container-low: "#1A1B19"
    surface-container: "#0E0F0E"
    on-surface: "#DFDCD2"
    on-surface-variant: "#8E8D86"
    outline: "#474A44"
    outline-variant: "#2D2F2B"
  light:
    primary: "#B5481B"
    on-primary: "#FFFFFF"
    surface: "#F2EFE9"
    surface-container-low: "#E8E4DC"
    surface-container: "#DFDBD2"
    on-surface: "#1A1B19"
    on-surface-variant: "#5C5B55"
    outline: "#6E716A"
    outline-variant: "#C9C6BE"
```

## Typography

A tipografia usa apenas duas famílias complementares, sem fontes sans-serif genéricas: **DotGothic16** (estilo matriz pontilhada de visor digital japonês dos anos 2000) para títulos de ensaio, notas observacionais e citações; e **IBM Plex Mono** para caminhos de diretório, códigos de arquivo (`DSC0412.JPG`), dados EXIF (`f/2.8 · 1/320s · iso 100`) e navegação em texto puro.

```yaml
typography:
  title-lg:
    fontFamily: "DotGothic16"
    fontSize: 22px
    fontWeight: 400
    lineHeight: 30px
    letterSpacing: 0px
  body-md:
    fontFamily: "DotGothic16"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  meta:
    fontFamily: "IBM Plex Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.2px
```

## Layout & Spacing

Estrutura direta sem barra de marketing, sem hero promocional e sem badges em pílula:

1. **Cabeçalho de diretório (`1px` inferior):** Caminho `~/cybershot/100MSDCF` + modelo da câmera à esquerda; abas em texto puro com colchetes (`[ mesa_de_luz ]`, `[ albuns_por_data ]`, `[ ensaios_e_notas ]`) à direita.
2. **Grade principal (`220px` + `1fr` em desktop):** Coluna lateral estreita com árvore de pastas por rolo (`> todos (07)`), links `.txt` de ensaios e resumo técnico; área principal fluida à direita.
3. **Mesa de luz assimétrica:** Abre com um quadro em destaque (`4:3`) ao lado de uma anotação de caderno em aspas, seguido por uma colagem em grade de 12 colunas com proporções variadas (`4:3`, `1:1`, `3:4`) e deslocamentos verticais sutis (`mt-lg`, `mt-xl`).

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
```

## Elevation & Depth

Superfície totalmente plana, sem sombras (`box-shadow` inexistente) e sem desfoque (`backdrop-blur` proibido). A separação entre áreas e fotografias acontece exclusivamente por linhas finas de `1px` (`#2D2F2B` para divisórias internas e `#474A44` para bordas dos quadros fotográficos, mudando para `#E06D3B` no hover/foco).

## Shapes

Rigidez geométrica absoluta de `0px` (`rounded-none`) em todos os quadros, caixas, botões e no visor modal. Não utilizar `rounded-full` nem chips/pílulas.

```yaml
rounded:
  none: 0px
  DEFAULT: 0px
```

## Motion & Micro-interaction

Sem animações decorativas, sem zoom em imagens e sem transições lentas. O único feedback visual é a troca seca da cor da borda de `#474A44` para `#E06D3B` ao passar o cursor ou focar um quadro, e a abertura imediata do `<dialog>` nativo de inspeção ao clicar em qualquer fotografia.

```yaml
motion:
  instant:
    duration: 0ms
    delay: 0ms
    timingFunction: linear
```

## Voice & Content Strategy

- **Tom de voz:** Íntimo, direto, em letras minúsculas para anotações, pastas e navegação (`mesa_de_luz`, `2007_bh_tarde`, `notas.txt`), preservando caixa alta apenas nos nomes originais de arquivo da câmera (`DSC0412.JPG`).
- **Legendas:** Secas e factuais abaixo de cada foto (`DSC0884.JPG · praia com flash direto`), sem adjetivos promocionais.
- **Carimbo de data:** Formato clássico de câmera digital compacta (`'07 10 14`) no canto inferior direito das miniaturas, com fundo `#0E0F0E` em 95% de opacidade para garantir leitura sobre áreas claras.
- **Regra de ouro (Do's & Don'ts):** Nunca adicionar badges arredondados, ícones decorativos, botões com gradiente, barras de busca ou textos de marketing acima da dobra.
