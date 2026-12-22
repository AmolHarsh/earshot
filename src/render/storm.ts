/** Half the horizontal view angle of the player's camera, in degrees, for a 16:9 screen. */
export const HALF_FOV = 42;
const TAN = Math.tan((HALF_FOV * Math.PI) / 180);

const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;
const FRAG = `
precision highp float;
uniform vec2 res; uniform float t, yaw, fog, flash; uniform sampler2D walkers; uniform float hasWalkers;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v; }
float fbm3(vec2 p){ float v=0., a=.5; for(int i=0;i<3;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v*1.12; }

vec3 scene(vec3 d, float az, float el){
  vec3 top = vec3(.012,.026,.075), mid = vec3(.035,.115,.235), low = vec3(.17,.42,.56);
  float h = clamp(el*1.5, 0., 1.);
  low = mix(vec3(.10,.25,.36), low, exp(-abs(az-.42)*1.6)*.8);
  vec3 c = mix(low, mid, smoothstep(0.,.22,h)); c = mix(c, top, smoothstep(.16,.8,h));
  // stars and moon
  vec2 sp = vec2(az, el)*90.; float s = hash(floor(sp));
  c += step(.9925, s)*smoothstep(.45,.0,length(fract(sp)-.5))*smoothstep(.12,.4,el)*(.5+.5*sin(t*2.+s*90.))*.9;
  vec2 m = vec2(az-.42, el-.36); float md = length(m);
  c += vec3(.75,.9,1.)*(smoothstep(.047,.043,md)*(.82+.18*noise(m*60.)) + .16*exp(-md*6.));
  // thunderheads on the horizon, edged with moonlight
  for(int i=0;i<2;i++){
    float k = float(i); float n = fbm(vec2(az*(1.6+k*1.3)+k*9.+t*.004*(1.+k), 3.+k*7.));
    float edge = (.40-.2*k)*n + .045 - .05*k; float bump = fbm(vec2(az*7.+k*4., el*8.-t*.01))*.09;
    float in_ = smoothstep(edge+bump+.012, edge+bump-.02, el);
    float rim = smoothstep(edge+bump-.09, edge+bump, el);
    vec3 cc = mix(vec3(.05,.11,.2), vec3(.32,.56,.7), rim*.6*(.45+.55*exp(-abs(az-.42)*1.2)));
    c = mix(c, cc, in_*(.92-.12*k));
  }
  if(d.y < 0.){
    // the cloud sea far below, then the landing deck the player stands on
    float tt = 26./-d.y; vec2 p = d.xz*tt; float n = fbm(p*.022+vec2(t*.05,0.));
    vec3 sea = mix(vec3(.035,.085,.16), vec3(.26,.47,.6), smoothstep(.35,.8,n)); float far = smoothstep(90.,900.,tt); sea = mix(sea, mix(vec3(.10,.25,.36), low, exp(-abs(az-.42)*1.6)*.8), far*far);
    c = mix(sea, c, smoothstep(-.012,.004,d.y));
    float td = 1.65/-d.y; vec2 q = d.xz*td; float r = length(q);
    if(r < 15.6){
      vec2 g = abs(fract(q*.5)-.5); float w = td*.0022;
      float line = smoothstep(.012+w,.004,min(g.x,g.y));
      vec3 deck = vec3(.028,.05,.085)*(.8+.5*noise(q*3.)) + vec3(.03,.07,.11)*line*.7;
      deck += vec3(.16,.4,.55)*.18*pow(max(0.,1.-r/16.),2.);
      float rr = abs(fract(r/5.+.5)-.5)*5.; deck += vec3(.2,.7,1.)*smoothstep(.06+w*1.5,.0,rr)*.55;
      deck += vec3(1.,.62,.25)*smoothstep(.22,.0,abs(r-15.2))*.75;
      deck = mix(deck, vec3(.1,.24,.34), smoothstep(6.,16.,r)*.45);
      c = mix(deck, c, smoothstep(15.45,15.6,r));
    }
  }
  return c;
}
void main(){
  vec2 uv = gl_FragCoord.xy/res; float asp = res.x/res.y;
  vec2 v = (uv*2.-1.)*vec2(1., 1./asp)*${TAN.toFixed(5)};
  float ax = atan(v.x), az = yaw+ax; float el = atan(v.y*cos(ax));
  vec3 d = vec3(sin(az)*cos(el), sin(el), cos(az)*cos(el));
  // storm cloud, three drifting layers at different depths so turning your head feels like turning
  float n1 = fbm(vec2(az*2.1+t*.035, el*2.8-t*.012));
  float n2 = fbm(vec2(az*4.2-t*.06+n1*.8, el*5.4+t*.02+7.));
  float n3 = fbm3(vec2(az*9.+t*.14, el*11.+n2*1.4));
  float n = n1*.5+n2*.34+n3*.16;
  vec3 fc = mix(vec3(.095,.15,.215), vec3(.56,.69,.77), smoothstep(.22,.82,n));
  fc *= mix(.62, 1.1, smoothstep(-.7,.75,el+.18*n1)); 
  fc += vec3(.55,.75,1.)*flash*(.25+.95*smoothstep(.3,.8,n1));
  // while fog is full nothing behind it is drawn at all: the screen cannot leak where anyone is
  vec3 c = fc;
  if(fog < .999){
    vec3 s = scene(d, az, el);
    if(hasWalkers > .5){ vec4 w = texture2D(walkers, vec2(uv.x, uv.y)); s = s*(1.-w.a)+w.rgb; }
    s += vec3(.5,.7,1.)*flash*.16;
    float a = smoothstep(n-.26, n+.26, fog*1.52-.26);
    c = mix(s, fc, a);
  }
  vec2 q = uv-.5; c *= 1.-dot(q,q)*.62;
  c += (hash(gl_FragCoord.xy+fract(t)*61.)-.5)*.018;
  gl_FragColor = vec4(c,1.);
}`;

/** The world the player looks at: a storm cloud, and the moonlit landing deck behind it. Drawn by one shader, no image files. */
export class Storm {
  private readonly gl: WebGLRenderingContext | null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private tex: WebGLTexture | null = null;
  private quality = 1;
  private slow = 0;
  private lost = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); });
    this.build();
  }
  get ok() { return !!this.gl && !this.lost; }

  private build() {
    const gl = this.gl;
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['res', 't', 'yaw', 'fog', 'flash', 'walkers', 'hasWalkers']) this.u[n] = gl.getUniformLocation(p, n);
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  /** Slower booth PCs get a softer cloud instead of a slower game. */
  private adapt(dt: number) {
    this.slow = dt > 26 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.quality > 0.45) { this.quality = Math.max(0.45, this.quality * 0.8); this.slow = 0; }
  }

  draw(cssW: number, cssH: number, now: number, dt: number, yawDeg: number, fog: number, flash: number, walkers: HTMLCanvasElement | null) {
    const gl = this.gl;
    if (!gl || this.lost) return;
    this.adapt(dt);
    const k = Math.min(1, 1920 / cssW) * Math.min(1.25, window.devicePixelRatio || 1) * this.quality;
    const w = Math.max(2, Math.round(cssW * k)), h = Math.max(2, Math.round(cssH * k));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(this.u.res, w, h);
    gl.uniform1f(this.u.t, (now / 1000) % 3600);
    gl.uniform1f(this.u.yaw, (yawDeg * Math.PI) / 180);
    gl.uniform1f(this.u.fog, fog); gl.uniform1f(this.u.flash, flash);
    gl.uniform1f(this.u.hasWalkers, walkers ? 1 : 0);
    if (walkers) { gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, walkers); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** Where something at this direction and distance lands on a w-by-h picture, for a camera facing `yaw`. Null when it is behind the edge of view. */
export function project(az: number, dist: number, yaw: number, w: number, h: number): { x: number; foot: number; pxPerM: number } | null {
  const rel = ((az - yaw) * Math.PI) / 180;
  if (Math.abs(rel) > 1.35) return null;
  const f = w / 2 / TAN;
  const depth = Math.max(0.6, dist * Math.cos(rel));
  return { x: w / 2 + Math.tan(rel) * f, foot: h / 2 + (1.65 / depth) * f, pxPerM: f / depth };
}
