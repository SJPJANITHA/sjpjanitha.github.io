/* The dive: Sri Lanka and its seabed in raw WebGL2, no libraries. Each part of the page runs a survey of its own over the real ground:
   satellite passes, multibeam lines, a drone flight, and raw points turning into a mesh, a surface and a chart. SURVEYS lists them.
   seabed.webp (lossless) holds real elevations: metres + 10000, high byte in red, low byte in green. */
const Dive = (() => {
  const W = 78.4, E = 84, S = 4.9, N = 10.5, SIZE = 100, K = 0.0018; // K: scene units per metre (about 11x vertical exaggeration)
  const x = lon => ((lon - W) / (E - W) - .5) * SIZE, z = lat => ((N - lat) / (N - S) - .5) * SIZE;
  const lonOf = X => W + (X / SIZE + .5) * (E - W), latOf = Z => N - (Z / SIZE + .5) * (N - S);
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), still = { paused: false, get matches() { return this.paused || calm.matches; } };

  // Where the camera is for each part of the page: [lon, lat, height], then where it looks.
  const VIEWS = {
    surface:    [[80.35, 3.4, 82], [80.75, 7.55, 0]],
    about:      [[78.9, 5.1, 26], [80.35, 7.0, 0]],
    colombo:    [[78.95, 6.25, 13], [79.95, 6.98, 0]],
    trincomalee:[[82.15, 9.1, 12], [81.2, 8.5, 0]],
    mannar:     [[79.2, 7.95, 13], [79.95, 9.0, 0]],
    sevanagala: [[81.3, 5.45, 12], [80.9, 6.4, 0]],
    belihuloya: [[80.45, 5.8, 11], [80.77, 6.72, 1.5]],
    hydai:      [[78.95, 6.45, -.75], [79.75, 6.95, -1.7]],
    swath:      [[78.95, 5.95, -2.7], [79.7, 6.35, -4.4]],
    services:   [[79.3, 5.65, -4.2], [79.9, 6.1, -5]],
    toolkit:    [[79.75, 5.35, -5.9], [80.3, 5.85, -6.1]],
    contact:    [[80.5, 5.12, -7.0], [80.62, 5.75, -6.5]],
  };

  // What is being measured at each stop. c: centre [lon, lat]; deg: heading; L: half the line length; sp: line spacing; n: lines; s: seconds a line takes; v: who measures, how high and how big.
  // mode 0: depth by multibeam or altimetry, 1: shallow depth from satellite pixels and laser tracks, 2: land relief, 3: field parcels, 4: points to mesh to surface, 5: coastal zones
  const SURVEYS = {
    surface:    { c: [80.98, 7.75], deg: 82, L: 40, sp: 11, n: 5, s: 4.5, mode: 0, v: 'sat', alt: 15, size: 2.3 },
    about:      { c: [79.95, 6.1], deg: -18, L: 17, sp: 17, n: 1, s: 9, mode: 4 },
    colombo:    { c: [79.55, 6.95], deg: 82, L: 8, sp: 1.9, n: 7, s: 4.2, mode: 0, v: 'boat', alt: 0, size: .62 },
    trincomalee:{ c: [81.5, 8.6], deg: 62, L: 10, sp: 15, n: 1, s: 7, mode: 5 },
    mannar:     { c: [79.6, 8.95], deg: 78, L: 11, sp: 3.4, n: 6, s: 3.6, mode: 1, v: 'sat', alt: 5.2, size: .62 },
    sevanagala: { c: [81.02, 6.38], deg: 20, L: 6.5, sp: 2, n: 5, s: 4, mode: 3, v: 'pin', alt: 0, size: .5 },
    belihuloya: { c: [80.78, 6.78], deg: 8, L: 6.5, sp: 1.7, n: 6, s: 3.8, mode: 2, v: 'drone', alt: 2.1, size: .42 },
    hydai:      { c: [79.5, 6.82], deg: 60, L: 6, sp: 1.5, n: 5, s: 5, mode: 0, v: 'boat', alt: 0, size: .42 },
    swath:      { c: [79.62, 6.33], deg: 50, L: 5, sp: 1.7, n: 5, s: 5, mode: 0, v: 'boat', alt: 0, size: .3 },
    toolkit:    { c: [80.25, 5.8], deg: 40, L: 8, sp: 12, n: 1, s: 9, mode: 4 },
    contact:    { c: [80.6, 5.7], deg: -60, L: 9, sp: 16, n: 1, s: 6, mode: 0 },
  };

  const COMMON = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform sampler2D uH, uN; uniform vec3 uCam; uniform float uT, uUnder, uFogD; uniform vec3 uFog; uniform vec4 uPing; // x, z, radius, strength
  uniform vec4 uReg, uRun; uniform vec2 uMode; // survey: centre and heading; half length, spacing, lines, progress; mode and strength
  vec2 local(vec2 p){ p-=uReg.xy; return vec2(dot(p,uReg.zw),dot(p,vec2(-uReg.w,uReg.z))); }
  float age(vec2 p){ // how long ago, in lines, this spot was measured; negative means not yet
    vec2 q=local(p); float i=floor(q.y/uRun.y+uRun.z*.5); if(uMode.y<=0.||i<0.||i>=uRun.z||abs(q.x)>uRun.x) return -1.;
    float s=q.x/uRun.x*.5+.5; if(mod(i,2.)>.5) s=1.-s; return uRun.w-i-s; }
  vec2 uvOf(vec2 p){ return p/${SIZE}.+.5; }
  float hAt(vec2 p){ vec2 u=uvOf(p); vec2 o=max(abs(u-.5)-.498,0.); float e=length(o)*40.; return mix(textureLod(uH,clamp(u,.002,.998),0.).r,-4000.,clamp(e*8.,0.,1.)); }
  `;
  const PAINT = `
  vec3 spectrum(float d){ // the depth colours a multibeam display uses: red is shoal, violet is deep
    float t=clamp(pow(d/4300.,.62),0.,1.)*6.;
    vec3 c[7]=vec3[7](vec3(.95,.22,.2),vec3(1.,.56,.16),vec3(.99,.88,.27),vec3(.32,.82,.42),vec3(.16,.78,.86),vec3(.2,.42,.93),vec3(.56,.27,.82));
    int i=int(min(floor(t),5.)); return mix(c[i],c[i+1],t-float(i)); }
  bool is(float m){ return abs(uMode.x-m)<.5; }
  vec3 cells(vec2 p){ vec2 g=floor(p),f=fract(p); float a=9.,b=9.,id=0.; // irregular fields: id, distance to the nearest edge
    for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 o=vec2(x,y); float h=fract(sin(dot(g+o,vec2(127.1,311.7)))*43758.5); vec2 c=o+.5+.34*vec2(cos(h*6.28),sin(h*6.28))-f; float d=max(abs(c.x)*1.05,abs(c.y)); if(d<a){b=a;a=d;id=h;}else if(d<b)b=d; }
    return vec3(id,b-a,0); }
  float line(float h,float step_){ float v=h/step_; float w=fwidth(v); return (1.-smoothstep(0.,1.4,abs(fract(v-.5)-.5)/max(w,1e-4)))*(1.-smoothstep(.25,.6,w)); }
  vec4 ping(vec2 p,float h){ // colour and how much of it to show
    if(uPing.w<=0.||h>0.) return vec4(0);
    float d=distance(p,uPing.xy), in_=uPing.z-d; if(in_<0.) return vec4(0);
    float a=exp(-in_/14.)*uPing.w, ring=exp(-in_*in_*(uUnder>.5?9.:1.6));
    vec3 c=spectrum(-h); c=mix(c,vec3(1),max(ring*.75,line(h,200.)*.45));
    return vec4(c,clamp(a+ring*uPing.w*.6,0.,1.)); }
  float tri(vec2 p){ vec2 f=fract(p), w=fwidth(p)*1.1; float a=min(min(f.x,1.-f.x)/w.x,min(f.y,1.-f.y)/w.y), d=abs(f.x-f.y)/(w.x+w.y); return 1.-smoothstep(.4,1.3,min(a,d)); }
  vec4 survey(vec2 p,float h,float shade){ // what the survey shows at this spot, and how strongly
    float t=age(p); if(t<0.) return vec4(0);
    float edge=exp(-t*26.), on=uMode.y; vec3 c; float a=.94; vec2 q=local(p);
    if(is(0.)){ if(h>=0.) return vec4(0); c=spectrum(-h)*shade; c=mix(c,vec3(1),line(h,uCam.y>30.?1000.:100.)*.42); }
    else if(is(1.)){ if(h>=0.||h<-46.) return vec4(0); float n=mix(1.1,.3,smoothstep(.1,1.1,t)); vec2 g=(floor(q/n)+.5)*n; vec2 w=uReg.xy+g.x*uReg.zw+g.y*vec2(-uReg.w,uReg.z); float d=-hAt(w); if(d<=0.) d=-h;
      c=spectrum(clamp(d,0.,46.)*85.)*(.93+.07*step(.5,fract((floor(q.x/n)+floor(q.y/n))*.5))); a*=1.-smoothstep(32.,46.,-h); }
    else if(is(2.)){ if(h<0.) return vec4(0); float k=clamp(h/2300.,0.,1.); c=mix(mix(vec3(.17,.52,.42),vec3(.93,.84,.45),smoothstep(0.,.35,k)),vec3(.86,.34,.22),smoothstep(.35,.95,k)); c*=shade*1.12; c=mix(c,vec3(1),line(h,100.)*.6); a=smoothstep(.0,.5,t)*.9; }
    else if(is(3.)){ if(h<0.||h>420.) return vec4(0); vec3 f=cells(q*vec2(1.25,1.6)); c=mix(vec3(.16,.47,.33),vec3(.86,.83,.36),f.x)*(.75+.35*shade); c=mix(c,vec3(1),(1.-smoothstep(.03,.07,f.y))*.9); a=.9*smoothstep(0.,.12,t-f.x*.25); }
    else if(is(4.)){ c=(h<0.?spectrum(-h):vec3(.94,.86,.62))*shade; float m=smoothstep(.16,.24,t), sf=smoothstep(.40,.60,t); float net=tri(q*1.7)*m*(1.-.75*smoothstep(.6,.8,t)); a=max(net*.9,sf*.94); c=mix(mix(vec3(.75,.97,.95),c,sf),vec3(1),net*.35*sf); c=mix(c,vec3(1),line(h,h<0.?200.:250.)*.5*smoothstep(.62,.8,t)); }
    else { float d=-h; if(h>=0.||d>2600.) return vec4(0); vec3 z=d<60.?vec3(1.,.62,.82):d<600.?vec3(.98,.86,.45):vec3(.35,.80,.84); float hatch=d<60.?0.:smoothstep(.55,.75,abs(fract((d<600.?q.x+q.y:q.x-q.y)*.9)*2.-1.)); c=z*(.72+.28*hatch)*(.55+.5*shade); float e=min(abs(d-60.)/max(fwidth(d),.01),abs(d-600.)/max(fwidth(d),.01)); c=mix(c,vec3(1),1.-smoothstep(1.,2.4,e)); a=.9*(1.-smoothstep(2300.,2600.,d)); }
    c=mix(c,vec3(1.,.78,.9),edge*.85); return vec4(c,max(a,edge*.9)*on); }
  float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
  vec3 fog(vec3 c,float d){ return mix(uFog,c,exp(-d*uFogD)); }`;

  const LAND_V = COMMON + `
  layout(location=0) in vec2 a; uniform mat4 uM; out vec3 vP; out float vH;
  void main(){ vH=hAt(a); vP=vec3(a.x,vH*${K},a.y); gl_Position=uM*vec4(vP,1); }`;
  const LAND_F = COMMON + PAINT + `
  in vec3 vP; in float vH; out vec4 o;
  void main(){
    vec3 n=normalize(textureLod(uN,uvOf(vP.xz),0.).rgb*2.-1.); float dist=distance(vP,uCam); vec3 c;
    if(vH>0.&&uUnder<.5){
      float sun=clamp(dot(n,normalize(vec3(-.55,.62,-.4))),0.,1.);
      c=mix(vec3(.945,.875,.66),vec3(.80,.66,.40),smoothstep(0.,1700.,vH)); // chart buff
      c*=.42+.86*sun; c=mix(c,vec3(.36,.29,.17),line(vH,250.)*.22);
      vec4 v=survey(vP.xz,vH,.45+.75*sun); c=mix(c,v.rgb,v.a);
    } else {
      float day=exp(vH/520.); // sunlight dies quickly with depth
      float up=clamp(n.y,0.,1.), slope=pow(1.-up,.7);
      vec3 sed=mix(vec3(.52,.60,.55),vec3(.24,.36,.38),slope);
      vec3 toCam=normalize(uCam-vP); float lamp=clamp(dot(n,toCam)*.75+.25,0.,1.)*exp(-dist*.085);
      c=sed*(day*vec3(.5,.95,.9)*(.35+.65*clamp(dot(n,normalize(vec3(-.4,.8,-.3))),0.,1.))+lamp*vec3(.62,.86,.86)*.95);
      c+=line(vH,100.)*vec3(.10,.24,.25)*exp(-dist*.09);
      vec4 p=ping(vP.xz,vH); float sh=.35+.75*clamp(dot(n,normalize(vec3(-.5,.6,-.4))),0.,1.); if(uUnder<.5) c=vec3(.03,.25,.30)*(.55+.6*sh); // ground seen sideways through the glass, just outside the survey
      vec4 v=survey(vP.xz,vH,sh); c=mix(c,v.rgb,v.a); c=mix(c,p.rgb*sh,p.a*.92); p.a=max(p.a,v.a);
      if(uUnder>.5){ o=vec4(mix(fog(c,dist),c,p.a*.55*exp(-dist*.02)),1); return; }
    }
    c=mix(c,uFog,smoothstep(38.,49.,length(vP.xz-vec2(-8.,-3.))));
    o=vec4(c,1);
  }`;
  const SEA_V = COMMON + `
  layout(location=0) in vec2 a; uniform mat4 uM; out vec3 vP;
  void main(){ vP=vec3(a.x*4.,0.,a.y*4.); gl_Position=uM*vec4(vP,1); }`;
  const SEA_F = COMMON + PAINT + `
  in vec3 vP; out vec4 o; uniform vec4 uBoat; uniform vec2 uDir;
  float wave(vec2 p){ return noise(p*1.3+uT*.22)+.5*noise(p*2.9-uT*.31)+.25*noise(p*6.3+uT*.4); }
  void main(){
    vec3 v=normalize(uCam-vP); float dist=distance(vP,uCam), near=exp(-dist*.012);
    float e=.18, w=wave(vP.xz); vec3 n=normalize(vec3((w-wave(vP.xz+vec2(e,0)))*.5*near,1.,(w-wave(vP.xz+vec2(0,e)))*.5*near));
    if(uUnder>.5){ // the surface from below
      float g=pow(clamp(w-.55,0.,1.),2.)*1.3; vec3 c=vec3(.18,.62,.62)+g*vec3(.5,.7,.62);
      o=vec4(fog(c,dist*1.3),1); return; }
    float h=min(hAt(vP.xz),-.01), d=mix(-h,4000.,smoothstep(38.,49.,max(abs(vP.x),abs(vP.z)))); // the data ends in open sea, without an edge
   
    vec3 c=mix(vec3(.45,.80,.74),vec3(.10,.50,.54),1.-exp(-d/70.)); c=mix(c,vec3(.02,.215,.275),1.-exp(-d/1500.));
    vec2 u=uvOf(vP.xz); if(all(lessThan(abs(u-.5),vec2(.498)))){ vec3 b=textureLod(uN,u,0.).rgb*2.-1.; float s=dot(normalize(b),normalize(vec3(-.55,.62,-.4)))-.62; c*=1.+s*.75*(1.-smoothstep(36.,48.,length(vP.xz-vec2(-6.,-2.)))); c+=line(h,1000.)*vec3(.10,.17,.16)*.5; }
    float spec=pow(clamp(dot(reflect(-normalize(vec3(-.35,.75,-.75)),n),v),0.,1.),90.); 
    spec*=mix(.3,1.,smoothstep(15.,50.,uCam.y)); c+=spec*vec3(1.,.95,.82)*.55; c+=(w-.85)*.035;
    vec4 p=ping(vP.xz,h); c=mix(c,p.rgb,p.a*.9);
    c=mix(c,uFog,smoothstep(38.,60.,length(vP.xz-vec2(-7.,-2.))));
    float al=(1.-exp(-d/18.))*.97, t=age(vP.xz); bool wet=!(is(2.)||is(3.)); // measured water turns to glass, so the seabed shows through
    if(wet&&uMode.y>0.){ float cut=t>=0.?smoothstep(0.,.06,t):0.; if(is(1.)) cut*=1.-smoothstep(32.,46.,d); if(is(5.)) cut*=1.-smoothstep(2300.,2600.,d); if(is(4.)) cut*=.9;
      al*=1.-cut*uMode.y*(.86+.1*(1.-clamp(spec*3.,0.,1.))); }
    if(uBoat.w>0.){ vec2 b=vP.xz-uBoat.xy; float back=-dot(b,uDir), side=abs(dot(b,vec2(-uDir.y,uDir.x))), L=uBoat.z; // wake
      float k=back>0.?exp(-back/(L*5.))*(smoothstep(L*.16,0.,abs(side-back*.24))*.8+smoothstep(L*.22,0.,side)*.45):0.; c=mix(c,vec3(.93,1.,.98),k*uBoat.w); al=max(al,k*uBoat.w*.85); }
    o=vec4(c,al);
  }`;
  const SNOW_V = COMMON + `
  layout(location=0) in vec3 a; uniform mat4 uM; uniform float uPx; out float vA;
  void main(){ vec3 b=vec3(7.,5.,7.); vec3 p=a*b+vec3(sin(uT*.15+a.y*30.)*.06,-uT*.035,cos(uT*.12+a.x*30.)*.06);
    p=mod(p-uCam+b*.5,b)-b*.5+uCam; float d=distance(p,uCam); gl_Position=uM*vec4(p,1); gl_PointSize=clamp(uPx*.010*(1.+a.x)/d,1.,7.); vA=exp(-d*.55)*smoothstep(.15,.6,d)*(p.y<-.02?1.:0.); }`;
  const SNOW_F = COMMON + `
  in float vA; out vec4 o; void main(){ float r=length(gl_PointCoord-.5); o=vec4(.78,.95,.92,vA*.7*smoothstep(.5,.1,r)); }`;

  // soundings: each arrives with some noise and the odd spike, then is cleaned and settles on the ground
  const DOT_V = COMMON + PAINT.split('float line')[0] + `
  layout(location=0) in vec3 a; uniform mat4 uM; uniform float uPx; out vec4 vC;
  void main(){ vec2 q=vec2(a.x*uRun.x,a.y*uRun.z*uRun.y*.5); bool laser=is(1.); if(laser){ float i=floor((a.y*.5+.5)*uRun.z); q.y=(i+.5-uRun.z*.5)*uRun.y+(a.z-.5)*.10; }
    vec2 p=uReg.xy+q.x*uReg.zw+q.y*vec2(-uReg.w,uReg.z); float t=age(p), h=hAt(p); bool land=is(2.); gl_PointSize=1.; vC=vec4(0); gl_Position=vec4(2,2,2,1);
    if(t<0.||is(3.)||is(5.)||(land?h<=0.:h>=0.)||laser&&h<-46.) return;
    float r=fract(a.z*91.7), spike=step(.965,r), big=uCam.y>30.?3.:1., deep=uUnder>.5?.35:1.;
    float off=(a.z-.5)*(laser?.5:.55)*exp(-t*(laser?1.2:7.))+spike*(1.1+r)*sign(a.z-.5)*(1.-smoothstep(.28,.42,t)); off*=big*deep;
    vec3 P=vec3(p.x,h*${K}+off+.012*big,p.y); float d=distance(P,uCam); gl_Position=uM*vec4(P,1);
    gl_PointSize=clamp(uPx*(laser?.055:.042)*big*deep/d,1.,uUnder>.5?5.:6.);
    vec3 c=laser?vec3(.45,1.,.55):land?vec3(1.,.97,.86):mix(spectrum(-h),vec3(1),.35); if(spike>.5&&t<.42) c=vec3(1.,.3,.65);
    float stay=is(4.)?.15:land?.5:laser?.9:0.; vC=vec4(c,mix(1.,stay,smoothstep(is(4.)?.3:.15,is(4.)?.6:.9,t))*uMode.y*(uUnder>.5?exp(-d*.05):1.)); }`;
  const DOT_F = COMMON + `
  in vec4 vC; out vec4 o; void main(){ float r=length(gl_PointCoord-.5); o=vec4(vC.rgb,vC.a*smoothstep(.5,.36,r)); }`;
  // the beam, from the instrument down to the ground it is measuring right now
  const FAN_V = COMMON + `
  layout(location=0) in vec2 a; uniform mat4 uM; uniform vec3 uVeh; uniform vec4 uFan; out vec2 vA; // uFan: across direction, width, reach of the strip along the line
  void main(){ vec2 g=uVeh.xz+uFan.xy*a.x*uFan.z; float h=hAt(g)*${K}; if(uMode.x<.5?uVeh.y>1.:uMode.x<1.5) h=max(h,0.); vec3 P=mix(vec3(uVeh.x,uVeh.y,uVeh.z),vec3(g.x,h+.015,g.y),a.y); vA=a; gl_Position=uM*vec4(P,1); }`;
  const FAN_F = COMMON + `
  in vec2 vA; out vec4 o; uniform vec3 uTint; void main(){ float rays=.55+.45*smoothstep(.25,.5,abs(fract(vA.x*15.)-.5)), pulse=.75+.25*sin(vA.y*26.-uT*9.); float foot=smoothstep(.985,1.,vA.y);
    o=vec4(mix(uTint,vec3(1),foot),(mix(.5,.20,vA.y)*rays*pulse+foot*.6)*uMode.y); }`;
  const BODY_V = COMMON + `
  layout(location=0) in vec3 a; layout(location=1) in vec3 b; uniform mat4 uM; uniform vec3 uVeh; uniform vec4 uTurn; out vec3 vP, vC; // uTurn: heading, roll, size
  void main(){ vec3 p=a*uTurn.w; float r=uTurn.z; p=vec3(p.x,p.y*cos(r)-p.z*sin(r),p.y*sin(r)+p.z*cos(r)); p=vec3(p.x*uTurn.x-p.z*uTurn.y,p.y,p.x*uTurn.y+p.z*uTurn.x); vP=p+uVeh; vC=b; gl_Position=uM*vec4(vP,1); }`;
  const BODY_F = COMMON + `
  in vec3 vP, vC; out vec4 o; void main(){ vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); float l=.5+.6*clamp(dot(n,normalize(vec3(-.4,.8,.3))),0.,1.); o=vec4(vC*(uUnder>.5?l*.55+vec3(.0,.12,.14):vec3(l)),uMode.y); }`;

  // small models, built from boxes: [x, y, z, half sizes, colour, how much the front narrows]
  const WHITE = [1, 1, 1], DARK = [.07, .2, .26], PINK = [.95, .33, .62], BUFF = [.95, .84, .55], BLUE = [.16, .34, .72];
  const MODELS = {
    boat: [[0, .05, 0, 1, .22, .34, PINK, .05], [0, .3, 0, 1, .05, .34, WHITE, .05], [-.25, .52, 0, .34, .2, .22, WHITE, .8], [-.14, .58, 0, .25, .07, .23, DARK, .8], [-.45, .95, 0, .03, .26, .03, DARK, 1], [-.45, 1.1, 0, .05, .03, .24, WHITE, 1]],
    sat: [[0, 0, 0, .42, .36, .36, BUFF, 1], [0, 0, 1.45, .36, .03, .95, BLUE, 1], [0, 0, -1.45, .36, .03, .95, BLUE, 1], [0, 0, 0, .05, .05, 2.3, WHITE, 1], [.1, -.46, 0, .24, .12, .24, WHITE, .7]],
    drone: [[0, 0, 0, .4, .14, .24, WHITE, .7], [0, .06, 0, .9, .03, .05, DARK, 1], [0, .06, 0, .05, .03, .9, DARK, 1], [.85, .14, 0, .34, .015, .34, PINK, 1], [-.85, .14, 0, .34, .015, .34, PINK, 1], [0, .14, .85, .34, .015, .34, PINK, 1], [0, .14, -.85, .34, .015, .34, PINK, 1], [.1, -.2, 0, .12, .1, .12, DARK, 1]],
    pin: [[0, 1.62, 0, .42, .26, .42, PINK, 1], [0, 1.9, 0, .2, .06, .2, WHITE, 1], [0, 1.2, 0, .3, .18, .3, PINK, 1], [0, .85, 0, .18, .18, .18, PINK, 1], [0, .35, 0, .07, .35, .07, PINK, 1]],
  };
  const model = parts => { const out = []; for (const [x, y, z, a, b, c, col, nose] of parts) { const v = (i, j, k) => [x + i * a, y + j * b, z + k * c * (i > 0 ? nose : 1)];
    for (const [p, q, r, s] of [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]]]) for (const e of [p, q, r, p, r, s]) out.push(...v(...e), ...col); } return new Float32Array(out); };

  let gl, cv, H, R, P = {}, geo = {}, M = new Float32Array(16), cam = null, view = null, pingS = null, scale = 1, running = false, lost = true, wanted = false, onFrame = () => {}, dirty = true, vw = 1, vh = 1;
  const mouse = [0, 0], sway = [0, 0];

  // Shaders are handed over all at once and built in the background. Asking about one before it is done would freeze the page until it is.
  const prog = (v, f) => { const p = gl.createProgram(); p.parts = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; }); gl.linkProgram(p); return p; };
  const built = async all => { const ext = gl.getExtension('KHR_parallel_shader_compile'), out = {};
    for (const k in all) { const p = all[k]; while (ext && !gl.isContextLost() && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 12));
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(p.parts.map(h => gl.getShaderInfoLog(h)).join('') || gl.getProgramInfoLog(p) || 'The graphics were lost');
      const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k] = gl.getUniformLocation(p, k); } out[k] = { p, u }; if (!ext) await rest(); }
    return out; };
  const rest = () => new Promise(r => setTimeout(r)); // lets the page scroll and paint between two pieces of work
  const buffer = (data, size) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0); return a; };
  const texture = (unit, inner, fmt, type, data) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inner, R, R, 0, fmt, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };

  const elevation = (X, Z) => { const c = (X / SIZE + .5) * (R - 1), r = (Z / SIZE + .5) * (R - 1); if (!(c >= 0 && r >= 0 && c < R - 1 && r < R - 1)) return null;
    const i = c | 0, j = r | 0, f = c - i, g = r - j, q = j * R + i; return (H[q] * (1 - f) + H[q + 1] * f) * (1 - g) + (H[q + R] * (1 - f) + H[q + R + 1] * f) * g; };

  // ready runs each time the scene can be drawn: at the start, and again if the device took the graphics away and gave them back
  async function init(canvas, ready) {
    cv = canvas; gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw Error('WebGL2 is not available');
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; running = false; document.documentElement.classList.add('flat'); });
    let work = Promise.resolve(); const begin = () => work = work.catch(() => {}).then(load).then(() => { if (gl.isContextLost()) throw Error('The graphics were lost'); lost = false; frames = slow = 0; ready(); run(wanted); });
    cv.addEventListener('webglcontextrestored', () => begin().catch(e => console.warn('The 3D sea could not restart:', e.message)));
    addEventListener('resize', () => dirty = true); addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse[0] = e.clientX / innerWidth - .5; mouse[1] = e.clientY / innerHeight - .5; } }, { passive: true });
    return begin();
  }
  async function load() { // everything the graphics chip holds
    const im = new Image(); im.src = 'seabed.webp?v=3'; const ground = im.decode(); ground.catch(() => {});
    const shaders = { land: prog(LAND_V, LAND_F), sea: prog(SEA_V, SEA_F), snow: prog(SNOW_V, SNOW_F), dot: prog(DOT_V, DOT_F), fan: prog(FAN_V, FAN_F), body: prog(BODY_V, BODY_F) };
    await ground; R = im.width;
    const flat = document.createElement('canvas'); flat.width = flat.height = R; const c2 = flat.getContext('2d', { willReadFrequently: true }); c2.drawImage(im, 0, 0); const px = c2.getImageData(0, 0, R, R).data;
    H = new Float32Array(R * R); for (let i = 0; i < H.length; i++) H[i] = px[i * 4] * 256 + px[i * 4 + 1] - 10000;
    await rest(); const nr = new Uint8Array(R * R * 4).fill(255), cell = SIZE / (R - 1), slope = K / (2 * cell);
    for (let j = 0, o = 0; j < R; j++) { if (j % 160 === 159) await rest(); for (let i = 0; i < R; i++, o += 4) { const q = j * R + i, nx = (H[q - (i > 0)] - H[q + (i < R - 1)]) * slope, nz = (H[q - (j > 0 ? R : 0)] - H[q + (j < R - 1 ? R : 0)]) * slope, m = 127.5 / Math.sqrt(nx * nx + 1 + nz * nz);
      nr[o] = nx * m + 127.5; nr[o + 1] = m + 127.5; nr[o + 2] = nz * m + 127.5; } }
    texture(0, gl.R16F, gl.RED, gl.FLOAT, H); texture(1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, nr);
    await rest();
    const G = innerWidth < 800 ? 300 : 460, v = new Float32Array(G * G * 2), ix = new Uint32Array((G - 1) ** 2 * 6); let k = 0;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { v[k++] = (i / (G - 1) - .5) * SIZE * .996; v[k++] = (j / (G - 1) - .5) * SIZE * .996; } k = 0;
    // The ground is cut into square tiles so that only the ones in view are drawn. Inside a tile the order is in strips 16 wide, so the graphics chip can reuse the corners it has just worked out.
    geo.tiles = []; const T = 46, last = G - 1, at = i => (i / last - .5) * SIZE * .996, px2 = i => (i / last * .996 + .002) * (R - 1);
    for (let tj = 0; tj < last; tj += T) { await rest(); for (let ti = 0; ti < last; ti += T) { const from = k, ei = Math.min(ti + T, last), ej = Math.min(tj + T, last); let lo = 1e9, hi = -1e9;
      for (let b = ti; b < ei; b += 16) for (let j = tj; j < ej; j++) for (let i = b; i < Math.min(b + 16, ei); i++) { const q = j * G + i; ix[k++] = q; ix[k++] = q + G; ix[k++] = q + 1; ix[k++] = q + 1; ix[k++] = q + G; ix[k++] = q + G + 1; }
      for (let j = Math.max(0, px2(tj) - 1 | 0); j <= Math.min(R - 1, px2(ej) + 2); j++) for (let i = Math.max(0, px2(ti) - 1 | 0); i <= Math.min(R - 1, px2(ei) + 2); i++) { const h = H[j * R + i]; if (h < lo) lo = h; if (h > hi) hi = h; }
      geo.tiles.push({ from: from * 4, n: k - from, x: [at(ti), at(ei)], y: [lo * K, hi * K], z: [at(tj), at(ej)] }); } }
    geo.land = buffer(v, 2); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    geo.sea = buffer(new Float32Array([-50, -50, 50, -50, -50, 50, 50, 50]), 2);
    geo.snow = buffer(Float32Array.from({ length: 700 * 3 }, Math.random), 3);
    const D = innerWidth < 800 ? 104 : 190, dots = new Float32Array(D * D * 3); k = 0; for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { dots[k++] = (i + Math.random()) / D * 2 - 1; dots[k++] = (j + Math.random()) / D * 2 - 1; dots[k++] = Math.random(); }
    geo.dot = buffer(dots, 3); geo.dots = D * D;
    geo.fan = buffer(Float32Array.from({ length: 33 * 2 * 8 }, (_, i) => { const q = i >> 1, row = q / 66 | 0, col = q % 66; return i % 2 ? (row + (col & 1)) / 4 : (col >> 1) / 32 - .5; }), 2); // four bands, so the beam bends over the ground
    for (const m in MODELS) { const d = model(MODELS[m]); geo[m] = buffer(d, 3); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); geo[m + 'N'] = d.length / 6; }
    P = await built(shaders);
    gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  /* The survey under way: which one, how far along, and where the boat, satellite or drone is. */
  const job = { // shy: the page asks the instrument to fade while it would sit behind text
    name: '', want: '', shy: false, seen: 1, w: 0, t: 0, prog: 0, rest: 0 }, TURN = .22; let rush = 0;
  function survey(dt) {
    if (job.name !== job.want || job.rest > 5) { job.w -= dt * 2.6; if (job.w <= 0 || still.matches) { job.w = 0; job.t = 0; job.rest = 0; job.name = job.want; } } else job.w = Math.min(1, job.w + dt * 2);
    const j = SURVEYS[job.name]; job.now = null; if (!j) return; if (still.matches) { job.w = 1; job.prog = j.n + .8; return; }
    rush *= Math.exp(-dt * 3); job.t += dt / j.s * (1 + Math.min(rush, 2.5));
    const whole = j.n * (1 + TURN) - TURN, i = Math.min(j.n - 1, job.t / (1 + TURN) | 0), u = job.t - i * (1 + TURN), on = Math.min(u, 1);
    job.prog = job.t >= whole ? j.n + Math.min(.9, job.t - whole) : i + on; if (job.t > whole + .9) job.rest += dt;
    const th = j.deg * Math.PI / 180, dir = i % 2 ? -1 : 1, over = Math.max(0, u - 1), last = i === j.n - 1, half = Math.PI * Math.min(1, over / TURN);
    let a = (on * 2 - 1) * j.L * dir, b = (i + .5 - j.n / 2) * j.sp, yaw = th + (dir < 0 ? Math.PI : 0); // along the line, then a half circle onto the next one
    if (over && last) a += over * j.L * 2 * dir; else if (over) { a += Math.sin(half) * j.sp * .5 * dir; b += (1 - Math.cos(half)) * j.sp * .5; yaw += half * dir; }
    const C = Math.cos(th), Z = Math.sin(th), X = x(j.c[0]) + a * C - b * Z, Y = z(j.c[1]) + a * Z + b * C, e = elevation(X, Y);
    const y = j.v === 'boat' ? Math.sin(job.t * 9) * .02 * j.size : j.v === 'pin' ? Math.max(0, e || 0) * K : j.v === 'drone' ? 3.2 * .0 + Math.max(0, e || 0) * K * .55 + j.alt : j.alt;
    job.seen += ((job.shy || j.v === 'pin' && !(e > 0 && e < 420) ? 0 : 1) - job.seen) * Math.min(1, dt * 7); const fade = job.seen < .02 ? 0 : job.w * job.seen;
    job.now = { x: X, y, z: Y, e, yaw, C, Z, line: i + 1, n: j.n, kind: j.v, mode: j.mode, name: job.name, busy: !over, done: last && over > 0, w: last && over ? Math.max(0, 1 - over * 1.6) * fade : fade };
  }

  const at = ([a, b, y]) => [x(a), y, z(b)];
  // from, to: view names; f: 0..1 between them; side: which half of the screen the scene should favour
  function setView(from, to, f, sideA, sideB, through = 0) { // through: -1..1, how far past the middle of its own section the page is
    job.want = f > .5 ? to : from;
    const s = f * f * (3 - 2 * f), A = VIEWS[from], B = VIEWS[to], m = (p, q) => at(p).map((v, i) => v + (at(q)[i] - v) * s);
    view = { p: m(A[0], B[0]), t: m(A[1], B[1]), side: sideA + (sideB - sideA) * s };
    if (!still.matches) { const a = through * .2 * (view.p[1] < 0 ? .5 : 1), dx = view.p[0] - view.t[0], dz = view.p[2] - view.t[2]; view.p[0] = view.t[0] + dx * Math.cos(a) - dz * Math.sin(a); view.p[2] = view.t[2] + dx * Math.sin(a) + dz * Math.cos(a); }
    if (!cam || still.matches) { cam = { p: [...view.p], t: [...view.t], side: view.side }; } dirty = true;
  }

  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let basis;
  function matrices(p, t, side) {
    const w = vw, h = vh, asp = w / h, tall = asp < .95, fov = tall ? 52 : 40, f = 1 / Math.tan(fov * Math.PI / 360);
    const sx = tall ? 0 : side * .34, sy = tall ? (p[1] > 30 ? .5 : .4) : 0; // slide the picture sideways (or up, on phones) to leave room for text
    const F = norm(sub(t, p)), Rt = norm(cross(F, [0, 1, 0])), U = cross(Rt, F), nr = p[1] < 0 ? .05 : .8, fr = p[1] < 0 ? 140 : 420;
    basis = { p, F, Rt, U, f, asp, sx, sy };
    const V = [Rt[0], U[0], -F[0], 0, Rt[1], U[1], -F[1], 0, Rt[2], U[2], -F[2], 0, -dot(Rt, p), -dot(U, p), dot(F, p), 1];
    const Q = [f / asp, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (fr + nr) / (nr - fr), -1, 0, 0, 2 * fr * nr / (nr - fr), 0];
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let i = 0; i < 4; i++) s += Q[i * 4 + r] * V[c * 4 + i]; M[c * 4 + r] = s; }
  }
  const inView = t => { let out = 31; // a tile is skipped only when all eight of its corners are beyond the same side of the picture
    for (let c = 0; c < 8 && out; c++) { const X = t.x[c & 1], Y = t.y[c >> 1 & 1], Z = t.z[c >> 2], g = i => M[i] * X + M[i + 4] * Y + M[i + 8] * Z + M[i + 12], w = g(3), a = g(0), b = g(1);
      out &= (a < -w ? 1 : 0) | (a > w ? 2 : 0) | (b < -w ? 4 : 0) | (b > w ? 8 : 0) | (g(2) < -w ? 16 : 0); }
    return !out; };
  const project = (X, Y, Z) => { const c = i => M[i] * X + M[i + 4] * Y + M[i + 8] * Z + M[i + 12], w = c(3); return w <= 0 ? null : [(c(0) / w * .5 + .5) * vw, (.5 - c(1) / w * .5) * vh, w]; };
  function pick(cx, cy) { // where a tap on the screen meets the sea or the seabed
    const b = basis, nx = (cx / cv.clientWidth * 2 - 1 - b.sx) / b.f * b.asp, ny = (1 - cy / cv.clientHeight * 2 - b.sy) / b.f;
    const d = norm(b.F.map((v, i) => v + b.Rt[i] * nx + b.U[i] * ny)), under = b.p[1] < 0;
    let s = 0; for (let i = 0; i < 900; i++) { s += under ? .06 + s * .01 : .3; const q = b.p.map((v, k) => v + d[k] * s), e = elevation(q[0], q[2]);
      if (e === null) { if (s > 200) return null; if (under) return null; continue; }
      if (q[1] <= Math.max(e * K, under ? -1e9 : 0)) return { x: q[0], z: q[2], e }; if (under && q[1] > 0) return null; }
    return null; }
  function ping(X, Z) { const e = elevation(X, Z); pingS = { x: X, z: Z, t0: performance.now(), e }; dirty = true; return e; }

  let last = 0, slow = 0, frames = 0, t0 = 0;
  function draw(now) {
    if (!running) return; requestAnimationFrame(draw);
    if (still.matches && !dirty) return; dirty = false;
    const dt = Math.min((now - last) / 1000, .1); last = now; t0 ||= now; vw = cv.clientWidth; vh = cv.clientHeight; // the waves start where the still picture shows them
    if (++frames > 20) { slow += dt > (scale > .8 ? .027 : .04) ? 1 : -1; if (slow > 25) { scale = Math.max(.45, scale * .88); slow = 0; } slow = Math.max(slow, 0); } // fewer pixels on slower devices, a little at first and more only if it still struggles
    const ease = 1 - Math.exp(-dt * 5); for (const k of ['p', 't']) cam[k] = cam[k].map((v, i) => v + (view[k][i] - v) * ease); cam.side += (view.side - cam.side) * ease;
    for (const i of [0, 1]) sway[i] += ((still.matches ? 0 : mouse[i]) - sway[i]) * ease;
    survey(dt); const go = job.now;
    const D = Math.hypot(...sub(cam.t, cam.p)), rt = norm(cross(norm(sub(cam.t, cam.p)), [0, 1, 0])), p = cam.p.map((v, i) => v + rt[i] * sway[0] * D * .12); p[1] -= sway[1] * D * (p[1] > 0 ? .08 : .02);
    const floor = elevation(p[0], p[2]); if (p[1] < .6 && floor !== null) p[1] = Math.max(p[1], floor * K + .35); if (view.p[1] < 0 && p[1] > -.06 && p[1] < .2) p[1] = -.06;
    const under = p[1] < 0;
    const p0 = p[1]; if (!under && vw < vh * .95) for (const i of [0, 1, 2]) p[i] = cam.t[i] + (p[i] - cam.t[i]) * (p0 > 30 && vw < 761 ? 1.5 : 1.22); // step back on tall screens
    const dpr = Math.min(devicePixelRatio || 1, 1.6) * scale, w = Math.round(vw * dpr), h = Math.round(vh * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); matrices(p, cam.t, cam.side);
    const q = Math.exp(p[1] / 2.1), fog = under ? [.015 + .07 * q, .085 + .33 * q, .115 + .34 * q] : [.02, .215, .275];
    gl.clearColor(...fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let pg = [0, 0, 0, 0]; if (pingS) { const t = still.matches ? 1.4 : (now - pingS.t0) / 1000, st = Math.max(0, 1 - t / (under ? 9 : 6)); if (st <= 0) pingS = null; else pg = [pingS.x, pingS.z, .1 + t * (under ? 3.4 : 13), Math.min(1, st * 1.8)]; }
    const J = SURVEYS[job.name], th = J ? J.deg * Math.PI / 180 : 0, reg = J ? [x(J.c[0]), z(J.c[1]), Math.cos(th), Math.sin(th)] : [0, 0, 1, 0], lit = J ? job.w : 0, head = go ? [Math.cos(go.yaw), Math.sin(go.yaw)] : [1, 0];
    const use = o => { gl.useProgram(o.p); const u = o.u; u.uM && gl.uniformMatrix4fv(u.uM, false, M); u.uH && gl.uniform1i(u.uH, 0); u.uN && gl.uniform1i(u.uN, 1); u.uCam && gl.uniform3fv(u.uCam, p); u.uT && gl.uniform1f(u.uT, still.matches ? 3 : 3 + (now - t0) / 1000 % 3600); u.uUnder && gl.uniform1f(u.uUnder, +under); u.uFog && gl.uniform3fv(u.uFog, fog); u.uFogD && gl.uniform1f(u.uFogD, .075); u.uPing && gl.uniform4fv(u.uPing, pg); u.uPx && gl.uniform1f(u.uPx, h);
      u.uReg && gl.uniform4fv(u.uReg, reg); u.uRun && gl.uniform4f(u.uRun, J ? J.L : 1, J ? J.sp : 1, J ? J.n : 0, job.prog); u.uMode && gl.uniform2f(u.uMode, J ? J.mode : 0, lit);
      u.uBoat && gl.uniform4f(u.uBoat, go?.x ?? 0, go?.z ?? 0, J?.size ?? 1, go?.kind === 'boat' ? go.w : 0); u.uDir && gl.uniform2fv(u.uDir, head); u.uVeh && go && gl.uniform3f(u.uVeh, go.x, go.y, go.z); };
    gl.disable(gl.BLEND); use(P.land); gl.bindVertexArray(geo.land); for (const t of geo.tiles) if (inView(t)) gl.drawElements(gl.TRIANGLES, t.n, gl.UNSIGNED_INT, t.from);
    gl.enable(gl.BLEND); gl.depthMask(false); use(P.sea); gl.bindVertexArray(geo.sea); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (lit > 0) {
      if (J.mode !== 3 && J.mode !== 5) { use(P.dot); gl.bindVertexArray(geo.dot); gl.drawArrays(gl.POINTS, 0, geo.dots); }
      if (go?.kind && go.w > 0) {
        gl.depthMask(true); use(P.body); gl.uniform4f(P.body.u.uTurn, head[0], head[1], go.kind === 'boat' ? Math.sin(job.t * 7) * .06 : 0, J.size); gl.uniform2f(P.body.u.uMode, J.mode, go.w); gl.bindVertexArray(geo[go.kind]); gl.drawArrays(gl.TRIANGLES, 0, geo[go.kind + 'N']); gl.depthMask(false);
        if (go.busy && go.kind !== 'pin') { gl.blendFunc(gl.SRC_ALPHA, gl.ONE); use(P.fan); gl.uniform2f(P.fan.u.uMode, J.mode, go.w); gl.uniform4f(P.fan.u.uFan, -go.Z, go.C, J.sp, 0); gl.uniform3fv(P.fan.u.uTint, J.mode === 1 ? [.45, 1, .6] : J.mode === 2 ? [1, .8, .5] : [1, .62, .82]); gl.bindVertexArray(geo.fan); for (let i = 0; i < 4; i++) gl.drawArrays(gl.TRIANGLE_STRIP, i * 66, 66); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
      }
    }
    gl.depthMask(true);
    if (under) { gl.depthMask(false); use(P.snow); gl.bindVertexArray(geo.snow); gl.drawArrays(gl.POINTS, 0, 700); gl.depthMask(true); }
    onFrame({ depth: Math.max(0, -p[1] / K), floor, lon: lonOf(p[0]), lat: latOf(p[2]), under, go });
    if (still.matches && Math.hypot(...sub(view.p, cam.p)) > .01) dirty = true;
  }
  const run = on => { wanted = on; if (on && !running && !lost && view) { running = true; dirty = true; last = performance.now(); requestAnimationFrame(draw); } else if (!on) running = false; };
  return { init, refresh() { dirty = true; }, setView, hurry(v) { rush = Math.max(rush, v); }, job, SURVEYS, run, pick, ping, project, elevation, x, z, K, get size() { return R; }, heights: () => H, lonOf, latOf, still, set onFrame(f) { onFrame = f; } };
})();
