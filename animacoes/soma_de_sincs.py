"""Reconstrução de um sinal por soma de sincs.

Acompanha o post "Como reconstruir um sinal a partir de amostras" e usa os
mesmos números: senoide de 1 Hz, fs = 5 Hz, 15 amostras em 3 segundos.

    uv run manim -ql soma_de_sincs.py SomaDeSincs        (rascunho)
    TEMA=escuro IDIOMA=en uv run manim -qh --fps 30 soma_de_sincs.py SomaDeSincs
"""

import os

import numpy as np
from manim import *

# Paletas de docs/identidade-visual.md. Do claro para o escuro só trocam as cores.
TEMAS = {
    "claro": dict(papel="#f7f8fc", tinta="#252639", suave="#5e6178", borda="#cfcedd",
                  acento="#7055d8", ceu="#0284c7", ambar="#b45309"),
    "escuro": dict(papel="#0f121d", tinta="#edf0fb", suave="#a0a6bf", borda="#40445e",
                   acento="#b6a2ff", ceu="#38bdf8", ambar="#f59e0b"),
}
C = TEMAS[os.environ.get("TEMA", "claro")]
TEXTOS = {
    "pt": dict(
        sinal="Um sinal contínuo: uma senoide de 1 Hz",
        medimos="Medimos só 5 pontos por segundo",
        lacuna="Entre uma amostra e outra, não sabemos nada",
        sinc="Cada amostra ganha uma curva: a sinc",
        zeros="Ela vale zero no instante de todas as outras amostras",
        peso="Multiplicada pelo valor medido, passa pela sua amostra",
        soma="Agora somamos as curvas, uma amostra por vez",
        voltou="A senoide voltou",
        compara="Comparando com o sinal original",
        meio="No meio, a diferença é menor que 0,01",
        bordas="Nas bordas ela chega a 0,12",
        faltam="Ali faltam as amostras de antes e de depois",
        tempo="tempo (s)",
        reconstruida="reconstruída",
        original="original",
        ts="0{,}2",
    ),
    "en": dict(
        sinal="A continuous signal: a 1 Hz sine wave",
        medimos="We measure only 5 points per second",
        lacuna="Between samples, we know nothing",
        sinc="Each sample gets a curve: the sinc",
        zeros="It is zero at the instants of all the other samples",
        peso="Multiplied by the measured value, it passes through its sample",
        soma="Now we add the curves, one sample at a time",
        voltou="The sine wave is back",
        compara="Comparing with the original signal",
        meio="In the middle, the difference is below 0.01",
        bordas="At the edges, it reaches 0.12",
        faltam="The samples before and after are missing there",
        tempo="time (s)",
        reconstruida="reconstructed",
        original="original",
        ts="0.2",
    ),
}
TXT = TEXTOS[os.environ.get("IDIOMA", "pt")]
FONTE = os.environ.get("FONTE", "Segoe UI")

config.background_color = C["papel"]

F = 1.0
FS = 5.0
TS = 1 / FS
DURACAO = 3.0
N = 15
T = np.linspace(0, DURACAO, 1000)
X = np.sin(2 * np.pi * F * T)
AMOSTRAS = np.sin(2 * np.pi * F * np.arange(N) * TS)
SINCS = np.array([np.sinc((T - n * TS) / TS) for n in range(N)])
CONTRIB = AMOSTRAS[:, None] * SINCS
RECONSTRUIDA = CONTRIB.sum(axis=0)

# A amostra usada para explicar a sinc: no meio, com os dois lados visíveis, e
# de valor 0,59, para a multiplicação mudar a altura da curva de forma clara.
K = 7


class SomaDeSincs(Scene):
    def construct(self):
        self.eixos = Axes(
            x_range=[0, 3.05, 0.2], y_range=[-1.3, 1.3, 1],
            x_length=12.2, y_length=4.6, tips=False,
            axis_config=dict(color=C["borda"], stroke_width=2, tick_size=0.05),
            y_axis_config=dict(include_ticks=False),
        ).shift(DOWN * 0.45)
        numeros = VGroup(*[
            MathTex(str(s), color=C["suave"], font_size=32)
            .move_to(self.eixos.c2p(s, -1.3)) for s in (1, 2, 3)
        ])
        unidade = self.texto(TXT["tempo"], 22, C["suave"]).move_to(self.eixos.c2p(2.5, -1.3))

        self.legenda = None
        self.formula = None
        self.play(FadeIn(self.eixos), FadeIn(numeros), FadeIn(unidade), run_time=0.6)

        self.amostragem()
        self.uma_sinc()
        self.soma()
        self.comparacao()

    # ---- apoio ---------------------------------------------------------

    def texto(self, s, tamanho=30, cor=None, **kw):
        return Text(s, font=FONTE, font_size=tamanho, color=cor or C["tinta"], **kw)

    def curva(self, y, cor, largura=5, opacidade=1.0):
        pontos = self.eixos.c2p(np.column_stack([T, y, np.zeros_like(T)]))
        m = VMobject(stroke_color=cor, stroke_width=largura, stroke_opacity=opacidade)
        return m.set_points_as_corners(pontos)

    def narrar(self, legenda, formula=None, junto=()):
        """Troca a frase do topo e, se vier, a fórmula; `junto` entra com a frase nova."""
        nova = self.texto(legenda).to_edge(UP, buff=0.4)
        anims = [FadeIn(nova, shift=UP * 0.12), *junto]
        if self.legenda:
            self.play(FadeOut(self.legenda), run_time=0.2)
        if formula is not None:
            formula.next_to(nova, DOWN, buff=0.25)
            if self.formula:
                self.play(FadeOut(self.formula), run_time=0.2)
            anims.append(FadeIn(formula))
            self.formula = formula
        self.legenda = nova
        self.play(*anims, run_time=0.5)

    def tex(self, *partes, tamanho=40):
        return MathTex(*partes, color=C["tinta"], font_size=tamanho)

    def chaves(self):
        """Identifica as duas curvas da comparação, na linha dos números do eixo."""
        def chave(traco, nome, t):
            return VGroup(traco, self.texto(nome, 24)).arrange(RIGHT, buff=0.2).move_to(
                self.eixos.c2p(t, -1.3))

        cheia = Line(ORIGIN, RIGHT * 0.7, color=C["acento"], stroke_width=6)
        tracejada = DashedLine(ORIGIN, RIGHT * 0.7, color=C["tinta"], stroke_width=3.5)
        return VGroup(chave(cheia, TXT["reconstruida"], 0.5), chave(tracejada, TXT["original"], 1.5))

    # ---- cenas ---------------------------------------------------------

    def amostragem(self):
        self.narrar(TXT["sinal"], self.tex(r"x(t) = \sin(2\pi f t)"))
        original = self.curva(X, C["suave"])
        self.play(Create(original), run_time=1.6, rate_func=smooth)
        self.wait(0.8)

        self.narrar(TXT["medimos"],
                    self.tex(r"x[n] = x(nT_s), \qquad T_s = " + TXT["ts"] + r"\ \mathrm{s}"))
        self.hastes = VGroup(*[
            Line(self.eixos.c2p(n * TS, 0), self.eixos.c2p(n * TS, AMOSTRAS[n]),
                 color=C["borda"], stroke_width=3) for n in range(N)
        ])
        self.pontos = VGroup(*[
            Dot(self.eixos.c2p(n * TS, AMOSTRAS[n]), radius=0.085, color=C["tinta"])
            for n in range(N)
        ]).set_z_index(5)
        self.play(LaggedStart(*[
            AnimationGroup(FadeIn(h), FadeIn(p, scale=0.4))
            for h, p in zip(self.hastes, self.pontos)
        ], lag_ratio=0.25), run_time=2)
        self.wait(0.4)
        self.play(FadeOut(original), run_time=0.8)
        self.narrar(TXT["lacuna"])
        self.wait(1.4)

    def uma_sinc(self):
        outras = VGroup(*[self.pontos[n] for n in range(N) if n != K])
        self.narrar(TXT["sinc"],
                    self.tex(r"\operatorname{sinc}\!\left(\frac{t - nT_s}{T_s}\right)"))
        sinc = self.curva(SINCS[K], C["ceu"])
        self.play(outras.animate.set_opacity(0.2), self.hastes.animate.set_opacity(0.25),
                  run_time=0.5)
        self.play(Create(sinc), run_time=1.6)
        self.wait(0.6)

        self.narrar(TXT["zeros"])
        zeros = VGroup(*[
            Circle(radius=0.1, color=C["ceu"], stroke_width=3, fill_color=C["papel"], fill_opacity=1)
            .move_to(self.eixos.c2p(n * TS, 0)) for n in range(N) if n != K
        ]).set_z_index(6)
        self.play(LaggedStart(*[FadeIn(z, scale=0.4) for z in zeros], lag_ratio=0.12), run_time=1.4)
        self.wait(1.4)

        self.narrar(TXT["peso"],
                    self.tex(r"x[n]\,", r"\operatorname{sinc}\!\left(\frac{t - nT_s}{T_s}\right)"))
        self.play(Transform(sinc, self.curva(CONTRIB[K], C["ceu"])),
                  Indicate(self.pontos[K], color=C["ceu"], scale_factor=1.6), run_time=1.2)
        self.wait(1)
        self.play(FadeOut(sinc), FadeOut(zeros), outras.animate.set_opacity(1),
                  self.hastes.animate.set_opacity(1), run_time=0.5)

    def soma(self):
        self.narrar(TXT["soma"],
                    self.tex(r"\sum_{n=0}^{14} x[n]\,\operatorname{sinc}\!\left(\frac{t - nT_s}{T_s}\right)",
                             tamanho=36))
        passo = ValueTracker(0)

        def estado():
            p = min(passo.get_value(), N)
            n = min(int(p), N - 1)
            return n, p - n

        def parcial():
            n, fracao = estado()
            return CONTRIB[:n].sum(axis=0) + smooth(fracao) * CONTRIB[n]

        soma = always_redraw(lambda: self.curva(parcial(), C["acento"], 6).set_z_index(3))

        def parcela():
            n, fracao = estado()
            # Aparece no começo do passo e some no fim, já somada.
            visivel = np.clip(min(fracao / 0.15, (1 - fracao) / 0.25), 0, 1)
            return self.curva(CONTRIB[n], C["ceu"], 3.5, float(visivel)).set_z_index(2)

        azul = always_redraw(parcela)
        self.play(FadeIn(soma), run_time=0.3)
        self.add(azul)
        # As primeiras devagar, para dar tempo de entender; o resto acelera.
        self.play(passo.animate.set_value(5), run_time=6.5, rate_func=linear)
        self.play(passo.animate.set_value(N), run_time=6, rate_func=linear)
        self.remove(azul)
        soma.clear_updaters()
        self.soma_final = soma
        self.wait(0.3)
        self.narrar(TXT["voltou"])
        self.wait(1.2)

    def comparacao(self):
        self.narrar(TXT["compara"])
        original = DashedVMobject(self.curva(X, C["tinta"], 3.5), num_dashes=90).set_z_index(4)
        self.play(FadeOut(self.hastes), self.pontos.animate.set_opacity(0.35), run_time=0.4)
        self.play(Create(original), FadeIn(self.chaves()), run_time=1.6)
        self.wait(0.8)

        y_topo = self.eixos.c2p(0, 1.25)[1]
        y_base = self.eixos.c2p(0, -1.12)[1]

        def faixa(a, b, cor):
            x0, x1 = self.eixos.c2p(a, 0)[0], self.eixos.c2p(b, 0)[0]
            return Rectangle(width=x1 - x0, height=y_topo - y_base, stroke_width=0,
                             fill_color=cor, fill_opacity=0.13).move_to(
                                 [(x0 + x1) / 2, (y_topo + y_base) / 2, 0])

        meio = faixa(1, 2, C["acento"])
        self.narrar(TXT["meio"], junto=[FadeIn(meio)])
        self.wait(1.4)
        bordas = VGroup(faixa(0, 0.4, C["ambar"]), faixa(2.6, 3, C["ambar"]))
        self.narrar(TXT["bordas"], junto=[FadeOut(meio), FadeIn(bordas)])
        self.wait(1.4)
        self.narrar(TXT["faltam"],
                    self.tex(r"x(t) = \sum_{n=-\infty}^{\infty} x[n]\,"
                             r"\operatorname{sinc}\!\left(\frac{t - nT_s}{T_s}\right)", tamanho=36))
        self.wait(2.8)
