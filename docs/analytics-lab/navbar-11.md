# Analytics Lab 11: Navbar lateral

O Petroleum Shell inicia com Corporate Sapphire e Liquid Glass. A escolha
de paleta e a de acabamento ficam separadas; as amostras dos dois temas
usam o mesmo tratamento visual que a navbar.

| Paleta | Escura | Principal |
| --- | --- | --- |
| Corporate Sapphire | #101B30 | #203C65 |
| Corporate Steel | #001A40 | #003780 |
| Sapphire Metal | #10174F | #1647A6 |
| Petroleum Obsidian | #101D29 | #203E53 |
| Deep Atlantic | #101E25 | #20434F |

| Acabamento | Tratamento |
| --- | --- |
| Liquid Glass | Gradiente a 90 graus, mistura de 25%, halo de 13%, opacidade de 92%, desfoque de 1 px e sombra de 25%. Sem borda. |
| Anodized Metal | Cinco paradas a 158 graus, tom intermediario ate 76% e sombra de 48%. Sem reflexo branco. |
| Lateral Sweep | 90 graus, cor escura ate 40%, transicao pelos 60% restantes e sombra de 30%. Usa as duas cores puras da paleta. |
| Satin | Luz difusa de 48%, base com mistura de 20% a 155 graus e sombra de 34%. |
| Matte | Variacao cromatica de 8% a 170 graus e sombra de 14%. |

O marcador usa highlight de intensidade 1, extensao de 71%, direcao de
109 graus, difusao de 6 px, marcador de 6 px a 11 px da direita e
transicao de 570 ms. As cores derivam da paleta, sem depender do acabamento.

Preferencias locais e JSON antigos convertem Deep Gradient e Liquid Glass
para o novo Liquid Glass, Frosted Glass para Satin, Sapphire Sweep para
Lateral Sweep e Original para Matte. Valores numericos antigos sao aceitos
na importacao, mas nao alteram mais os perfis fixos nem sao exportados.
