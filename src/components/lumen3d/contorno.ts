import {
  AdditiveBlending, Color, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
  type PerspectiveCamera, type WebGLRenderer,
} from "three";

/**
 * Contorno violeta em volta dos conjuntos clicáveis.
 *
 * Cada conjunto é pintado chapado numa textura (vermelho: camada 1, verde: camada 2);
 * o contorno é a faixa entre duas dilatações dessa mancha, um pouco afastada da peça.
 */
export function criarContorno(renderer: WebGLRenderer) {
  const alvo = new WebGLRenderTarget(4, 4, { samples: 4 });
  const mancha = [0xff0000, 0x00ff00].map((color) => new MeshBasicMaterial({ color, blending: AdditiveBlending, depthTest: false, depthWrite: false }));
  const material = new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { mapa: { value: alvo.texture }, px: { value: new Vector2() }, cor: { value: new Color() }, forca: { value: new Vector2() } },
    vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `
      varying vec2 vU; uniform sampler2D mapa; uniform vec2 px, forca; uniform vec3 cor;
      vec2 dilatar(float r){
        vec2 m = texture2D(mapa, vU).rg;
        for (int i = 0; i < 20; i++) { float a = float(i) * 0.314159; m = max(m, texture2D(mapa, vU + vec2(cos(a), sin(a)) * px * r).rg); }
        return m;
      }
      void main(){ vec2 f = (dilatar(6.0) - dilatar(4.0)) * forca; gl_FragColor = vec4(cor, clamp(max(f.x, f.y), 0.0, 1.0)); }`,
  });
  const quadro = new Mesh(new PlaneGeometry(2, 2), material), tela = new Scene();
  quadro.frustumCulled = false; tela.add(quadro);

  return {
    cor(css: string) { material.uniforms.cor.value.set(css).convertLinearToSRGB(); },
    desenhar(cena: Scene, camera: PerspectiveCamera, W: number, H: number, dpr: number, forca: [number, number]) {
      if (Math.max(...forca) < 0.01) return;
      if (alvo.width !== Math.floor(W * dpr) || alvo.height !== Math.floor(H * dpr)) alvo.setSize(Math.floor(W * dpr), Math.floor(H * dpr));
      material.uniforms.px.value.set(1 / W, 1 / H); material.uniforms.forca.value.set(...forca);
      const camadas = camera.layers.mask;
      renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(alvo); renderer.clear(); renderer.autoClear = false;
      mancha.forEach((m, i) => { camera.layers.set(i + 1); cena.overrideMaterial = m; renderer.render(cena, camera); });
      cena.overrideMaterial = null; camera.layers.mask = camadas; renderer.setRenderTarget(null);
      renderer.render(tela, camera);
      renderer.autoClear = true; renderer.shadowMap.autoUpdate = true;
    },
    destruir() { alvo.dispose(); mancha.forEach((m) => m.dispose()); material.dispose(); quadro.geometry.dispose(); },
  };
}
