---
name: "Cyber-shot CRT Âmbar + Neovim"
description: "Sistema de design escuro inspirado em monitores CRT de fósforo âmbar e editores Vim/Neovim para arquivo pessoal de fotos da Sony Cyber-shot."
---

## Overview

O **Cyber-shot CRT Âmbar + Neovim** combina a leitura quente de um terminal de fósforo âmbar dos anos 80/90 com a ergonomia de um editor modal (`Vim` / `Neovim`) aplicada a um arquivo pessoal de fotografias da Sony Cyber-shot (`DSC-W610` / `DSC-W55`). A interface funciona como um ambiente de texto vivo onde as fotografias coloridas se destacam como janelas gráficas nítidas dentro de molduras de caracteres de caixa (`╔═══╗`), com barra lateral estilo `netrw`/`neo-tree`, abas numeradas em estilo bufferline, barra de status `lualine` no rodapé, desenho da câmera em ASCII e alternância instantânea para o modo experimental em arte ASCII.

## Colors

Paleta escura centrada em carvão profundo de tubo CRT (`#11100D`) e âmbar de fósforo (`#F59E0B` / `#FFB020`) para textos ativos, bordas e indicadores de modo. Textos de leitura longa e metadados usam âmbar suave dessaturado (`#D4A359`) e cinza quente (`#8C7A5B`) para evitar fadiga visual.

- **Surface & Panels:** `#11100D` para o fundo do monitor, `#181612` para painéis internos e `#0B0A08` para o fundo dos quadros fotográficos e do modal de inspeção.
- **Primary (Âmbar Fósforo):** `#FFB020` para o item ativo, cursor em bloco (`█`), bordas de foco e bloco de modo `[ NORMAL ]` na `lualine`.
- **Secondary (Âmbar Queimado / Carimbo):** `#E06D3B` para carimbos de data sobre as fotos (`'11 01 05`) e avisos de comando.

```yaml
colors:
  accent: "#FFB020"
  dark:
    primary: "#FFB020"
    on-primary: "#11100D"
    surface: "#11100D"
    surface-container-low: "#181612"
    surface-container: "#0B0A08"
    on-surface: "#F2DEC0"
    on-surface-variant: "#A89474"
    outline: "#7A5C2E"
    outline-variant: "#3D301C"
  light:
    primary: "#9A5B00"
    on-primary: "#FFFFFF"
    surface: "#F4EFE6"
    surface-container-low: "#EAE3D5"
    surface-container: "#DFD6C5"
    on-surface: "#1C1812"
    on-surface-variant: "#5E5445"
    outline: "#85745A"
    outline-variant: "#CFC5B4"
```

## Typography

Tipografia 100% fiel ao universo de terminal e visor digital, sem fontes sans-serif modernas: **IBM Plex Mono** para toda a interface de diretórios, `lualine`, `bufferline`, números de linha e metadados EXIF; e **DotGothic16** para títulos de álbuns, notas de ensaio e legendas nostálgicas.

```yaml
typography:
  title-lg:
    fontFamily: "DotGothic16"
    fontSize: 22px
    fontWeight: 400
    lineHeight: 30px
    letterSpacing: 0px
  body-md:
    fontFamily: "IBM Plex Mono"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  meta:
    fontFamily: "IBM Plex Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.3px
```

## Layout & Spacing

Arquitetura inspirada em uma janela do Neovim dividida em três regiões principais:

1. **Bufferline Superior (`1px` inferior):** Caminho `~/dsc06/100MSDCF` + modelo da câmera à esquerda; abas numeradas como buffers à direita (`1:grade  2:mesa_de_luz  3:albuns*  4:por_data  5:ensaios`), com asterisco e fundo âmbar invertido no buffer ativo.
2. **Árvore Lateral `netrw` / `neo-tree` (`240px`):** Lista de pastas com numeração discreta (`01`, `02`, `03`), cursor em bloco (`█`) no item focado, linhas vazias preenchidas com `~` em `#7A5C2E` até a base, desenho em ASCII da Cyber-shot (`DSC-W610`) e barra de uso do cartão (`[████░░░░░░] 64.6 mb`).
3. **Área Principal + `lualine` no Rodapé:** Grade de fotos/álbuns emoldurada por bordas finas ou caracteres de caixa (`╔═══╗`) com cantoneiras laranjas (`┌ ┐ └ ┘`) no hover. Na base da tela, uma barra `lualine` fixa mostra `[ NORMAL ]` (ou `[ VISOR ]` / `[ ASCII ]`), caminho do buffer ativo, posição (`1/7`) e linha de comando (`:ascii`, `hjkl`, `Enter`, `Esc`).

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
```

## Elevation & Depth

Superfície totalmente plana sem sombras (`box-shadow` proibido) e sem vidro fosco (`backdrop-blur` proibido). A hierarquia nasce das bordas em âmbar suave (`#3D301C` em repouso, `#7A5C2E` para divisórias de janela e `#FFB020` no foco ativo), além do contraste invertido na barra `lualine` e no buffer ativo.

## Shapes

Cantos estritamente retos (`0px` / `rounded-none`) em todos os painéis, quadros de imagem, botões de modo e no visor modal. Não utilizar bordas arredondadas (`rounded-full` proibido).

```yaml
rounded:
  none: 0px
  DEFAULT: 0px
```

## Motion & Micro-interaction

Comportamento seco e imediato de terminal. Sem zoom em imagens e sem transições lentas:

- **Foco e Hover:** Exibe cantoneiras ASCII (`┌ ┐ └ ┘`) ou move o cursor em bloco (`█`) instantaneamente.
- **Atalhos de Teclado (Vim-style):** `h` `j` `k` `l` (ou setas) navegam pelos quadros; `Enter` abre o visor de inspeção; `a` alterna entre foto original e arte ASCII (`[ ver_em_ascii ]`); `Esc` fecha o modal e retorna ao modo `NORMAL`.

```yaml
motion:
  instant:
    duration: 0ms
    delay: 0ms
    timingFunction: linear
```

## Voice & Content Strategy

- **Tom de voz:** Técnico, íntimo e econômico, todo em letras minúsculas para navegação, comandos e anotações (`albuns`, `mesa_de_luz`, `notas.txt`), preservando caixa alta apenas em códigos de câmera (`DSC0412.JPG`, `DSC-W610`) e modos da `lualine` (`NORMAL`, `VISOR`, `ASCII`).
- **Arte ASCII integrada:** Esquema da câmera em ASCII na barra lateral, barra de memória em blocos (`[████░░░░░░]`) e modo opcional `[ ver_em_ascii ]` dentro do visor de inspeção para converter qualquer foto em caracteres (`.:-=+*#%@`) mantendo as cores âmbar/papel sobre fundo `#0B0A08`.
- **Carimbo de data:** Formato clássico `'11 01 05` no canto inferior direito das fotos, com fundo `#0B0A08` em 95% de opacidade para leitura garantida.
