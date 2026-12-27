// The northern lights hero, saved when the Seychelles hero replaced it on the homepage. Not loaded by any page: admin/sky.js is made from it.
//
// To bring it back: paste this file into the main <script> of index.html where the Seychelles scene sits (just after
// the "dithered dissolve edges" block, which defines alignFade), and replace the seychelles(...) call with
//   aurora(document.getElementById('bg'),40,H=>alignFade(document.getElementById('f1'),H));
// It uses the page's shared pixel engine: rm, pick (the night palette P), BY, hash, vn, fbm, ridged, cl, sm, mix, TAU,
// thrAt and FB. Its #bg aria-label was:
//   "Pixel-art northern lights sweeping over snowy mountains and a frozen lake at night"

// aurora strand sprite: sharp bright lower edge, long fade, purple top
const SW=8,SH=160,spr=document.createElement('canvas');spr.width=SW;spr.height=SH;
{const s=spr.getContext('2d'),g=s.createLinearGradient(0,SH,0,0);
 [[0,'rgba(255,70,160,0)'],[.012,'rgba(255,85,170,.5)'],[.03,'rgba(215,255,200,.95)'],[.07,'rgba(120,255,175,.85)'],[.22,'rgba(50,235,145,.55)'],[.45,'rgba(30,190,140,.26)'],[.62,'rgba(60,100,170,.12)'],[.78,'rgba(190,50,120,.12)'],[.92,'rgba(210,40,80,.07)'],[1,'rgba(200,30,70,0)']].forEach(([o,c])=>g.addColorStop(o,c));
 s.fillStyle=g;s.fillRect(0,0,SW,SH);
 const h=s.createLinearGradient(0,0,SW,0);h.addColorStop(0,'rgba(0,0,0,0)');h.addColorStop(.5,'#000');h.addColorStop(1,'rgba(0,0,0,0)');
 s.globalCompositeOperation='destination-in';s.fillStyle=h;s.fillRect(0,0,SW,SH);}

// ribbons: lower-edge curves in 0..1 screen space
const RB=[
 {p:(s,t)=>[-.1+1.2*s+.07*Math.sin(TAU*s*1.6+t*.07+.5), .6-.44*s+.075*Math.sin(TAU*s*1.05+t*.09+1)+.025*Math.sin(TAU*s*3.1-t*.2)],len:.32,a:.22,w:2.4,k:1,env:s=>sm(0,.1,s)*(1-.55*sm(.7,1,s))},
 {p:(s,t)=>[-.05+1.1*s, .575+.022*Math.sin(TAU*s*2+t*.1)+.01*Math.sin(TAU*s*5-t*.22)],len:.1,a:.15,w:2,k:2,env:s=>.45+.55*sm(.3,.7,s)},
 {p:(s,t)=>[.2+.9*s+.03*Math.sin(TAU*s*2.3-t*.06), .24-.1*s+.04*Math.sin(TAU*s*1.4-t*.08+2)],len:.16,a:.09,w:2.6,k:3,env:s=>sm(0,.25,s)*(1-sm(.8,1,s))}
];

// ---------- animated aurora scene (hero) ----------
function aurora(bg,toff,onBuild){
 const cv=bg.querySelector('canvas'),ctx=cv.getContext('2d');
 const A=document.createElement('canvas'),ax=A.getContext('2d',{willReadFrequently:true});
 const Bc=document.createElement('canvas'),bx=Bc.getContext('2d'),Cc=document.createElement('canvas'),cx=Cc.getContext('2d');
 let cols=0,rows=0,img,out,thr,base,kind,snow,mi,ridgeRow,shoreR,tint;
 function build(){
  const W=bg.clientWidth,H=bg.clientHeight;if(!W||!H)return false;
  const cell=3;cols=Math.ceil(W/cell);rows=Math.ceil(H/cell);
  cv.width=A.width=cols;cv.height=A.height=rows;cv.style.width=cols*cell+'px';cv.style.height=rows*cell+'px';
  Bc.width=Math.max(2,Math.ceil(cols/3));Bc.height=Math.max(2,Math.ceil(rows/3));Cc.width=Math.max(2,Math.ceil(cols/9));Cc.height=Math.max(2,Math.ceil(rows/9));
  bg.style.setProperty('--c',cell+'px');
  img=ctx.createImageData(cols,rows);out=new Uint32Array(img.data.buffer);
  const n=cols*rows;thr=new Float32Array(n);base=new Float32Array(n*3);kind=new Uint8Array(n);snow=new Float32Array(n);mi=new Int32Array(n);
  ridgeRow=new Int32Array(cols);tint=new Float32Array(cols*3);
  const vS=.77;shoreR=Math.round(vS*rows);
  const sc=Math.max(H,W*.75),us=new Float32Array(cols),hN=new Float32Array(cols),hF=new Float32Array(cols),sN=new Float32Array(cols),e=.004;
  const rn=x=>ridged(x*1.05+2.3,9);
  for(let c=0;c<cols;c++){
   const u=c*cell/sc;us[c]=u;
   hN[c]=vS-.24*rn(u);hF[c]=vS-.035-.12*ridged(u*1.7+11,3);
   sN[c]=(rn(u+e)-rn(u-e))/(2*e);
   ridgeRow[c]=Math.max(0,Math.floor(Math.min(hN[c],hF[c])*rows)-3);
  }
  for(let r=0;r<rows;r++){
   const v=(r+.5)/rows;
   for(let c=0;c<cols;c++){
    const i=r*cols+c,u=us[c],x=c/cols;
    thr[i]=(BY[(r&3)*4+(c&3)]/16-.47)*.6+(hash(c,r)-.5)*.4;
    let R,G,B,K=0,S=0;
    if(r<shoreR){
     const k=cl(v/vS)**1.6,tx=(fbm(u*3,v*5,3)-.5)*8;
     R=4+20*k+tx*.4;G=6+24*k+tx*.5;B=18+58*k+tx;
     const vg=Math.exp(-((x-.12)**2)/.08-((v-vS)**2)/.018);R+=46*vg;G+=14*vg;B+=52*vg;
     const st=hash(c*13+5,r*7+3);
     if(st>.9955){const m=140+115*hash(c,r*5);R+=m;G+=m;B+=m*1.05}else if(st>.988){R+=40;G+=46;B+=70}
     if(v>hN[c]){
      // the face's slope is read off the skyline over a window that widens with depth, so a sharp crest stays a crisp ridge line up top
      // and blends into the broad face lower down, instead of the whole column flipping light and texture at once
      const d=v-hN[c],ew=e+d*0.5,s=d<.002?sN[c]:(rn(u+ew)-rn(u-ew))/(2*ew),wR=sm(-0.3,0.3,s),lit=s/(Math.abs(s)+2.5);
      const gA=wR<.999?fbm((u-d*1.2)*15,d*4+3,4):0,gB=wR>.001?fbm((u+d*1.2)*15,d*4+3,4):0,g=mix(gA,gB,wR),L=.5+.28*lit+(g-.5)*1.5+(vn(u*60,v*90)-.5)*.3-d*2.2;
      const sn=sm(.42,.62,L+(d<.02+.03*vn(u*9,2)?.3:0));
      R=mix(8,mix(80,175,cl(L)),sn);G=mix(12,mix(100,198,cl(L)),sn);B=mix(26,mix(150,228,cl(L)),sn);
      const m=sm(vS-.07,vS,v)*.55;R=mix(R,22,m);G=mix(G,30,m);B=mix(B,64,m);
      K=1;S=sn*.9+.2;
     }else if(v>hF[c]){
      const d=v-hF[c],g=fbm(u*22,d*6+9,3),L=.55+(g-.5)*1.1-d*1.5,sn=sm(.45,.65,L+(d<.015?.25:0));
      R=mix(R,mix(16,110,sn),.75);G=mix(G,mix(22,132,sn),.75);B=mix(B,mix(48,178,sn),.75);
      K=1;S=sn*.6+.1;
     }
    }else if(r<shoreR+Math.max(1,rows*.006)){
     const sn=.7+.3*vn(u*30,v*40);R=70*sn;G=84*sn;B=118*sn;K=3;S=1;
    }else{
     const d=(v-vS)/(1-vS),X=(u-.8)/(d+.06),Y=1/(d+.06);
     const ice=fbm(X*.35,Y*.9,4)>.62-.26*d;
     if(ice){
      const f=fbm(X*1.4,Y*3,3),w=Math.sin(X*1.6+fbm(X*.5,Y*.7,3)*9+Y*.4);
      let bri=.42+.38*d+.22*(f-.5)+.16*w*d;
      const ridge=Math.abs(fbm(X*.25+7,Y*.5,3)-.5);if(ridge<.03)bri+=.35*(1-ridge/.03);
      R=78*bri+12;G=96*bri+16;B=140*bri+26;
      const ck=Math.abs(fbm(X*1.1,Y*2.2,3)-.5);
      if(ck<.014){R*=.45;G*=.52;B*=.7}else if(ck<.024){R*=1.25;G*=1.22;B*=1.15}
      if(hash(c*3+1,r*11)>.9975-.002*d){R=G=B=215}
      K=3;S=.8;
     }else{
      const rip=Math.round(Math.sin(r*.9+u*7)*1.4*(1+d*2)),rr=Math.max(0,2*shoreR-r),cc=Math.min(cols-1,Math.max(0,c+rip)),j=(rr*cols+cc)*3;
      R=base[j]*.5+2;G=base[j+1]*.52+3;B=base[j+2]*.6+6;mi[i]=rr*cols+cc;K=2;
     }
    }
    base[i*3]=R;base[i*3+1]=G;base[i*3+2]=B;kind[i]=K;snow[i]=S;
   }
  }
  if(onBuild)onBuild(H);
  return true;
 }
 function drawAurora(t){
  ax.setTransform(1,0,0,1,0,0);ax.globalCompositeOperation='source-over';ax.globalAlpha=1;ax.fillStyle='#000';ax.fillRect(0,0,cols,rows);
  ax.globalCompositeOperation='lighter';
  const zx=cols*.5,zy=-rows*1.1,L=Math.max(rows,cols*.55),pulse=.85+.15*Math.sin(t*.37)*Math.sin(t*.13+1);
  for(const rb of RB){
   let len=0,prev=rb.p(0,t);
   for(let j=1;j<=48;j++){const p=rb.p(j/48,t);len+=Math.hypot((p[0]-prev[0])*cols,(p[1]-prev[1])*rows);prev=p}
   const N=Math.ceil(len*1.5);
   for(let j=0;j<N;j++){
    const s=j/N,p=rb.p(s,t),x=p[0]*cols,y=p[1]*rows;
    if(x<-20||x>cols+20)continue;
    const ray=vn(s*85+t*.5,rb.k*10+t*.25),br=rb.env(s)*(.55+.45*vn(s*4+t*.05,rb.k*3))*(.35+.65*ray*ray)*pulse;
    if(br<.02)continue;
    const sl=rb.len*L*(.6+.6*vn(s*32-t*.3,rb.k*20+t*.15));
    let dx=zx-x,dy=zy-y;const dl=Math.hypot(dx,dy);dx/=dl;dy/=dl;
    const px=-dy,py=dx,w=rb.w;
    ax.globalAlpha=Math.min(1,rb.a*br*3);
    ax.setTransform(px*w/SW,py*w/SW,-dx*sl/SH,-dy*sl/SH,x+dx*sl-px*w/2,y+dy*sl-py*w/2);
    ax.drawImage(spr,0,0);
   }
  }
  ax.setTransform(1,0,0,1,0,0);
  bx.globalCompositeOperation='copy';bx.imageSmoothingEnabled=true;bx.imageSmoothingQuality='high';if(FB)bx.filter='blur(2px)';bx.drawImage(A,0,0,Bc.width,Bc.height);
  cx.globalCompositeOperation='copy';cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';if(FB)cx.filter='blur(2px)';cx.drawImage(Bc,0,0,Cc.width,Cc.height);
  ax.imageSmoothingEnabled=true;ax.imageSmoothingQuality='high';ax.globalAlpha=.5;ax.drawImage(Bc,0,0,cols,rows);ax.globalAlpha=.85;ax.drawImage(Cc,0,0,cols,rows);
  ax.globalAlpha=1;ax.globalCompositeOperation='source-over';
 }
 function frame(t){
  if(!cols)return;
  drawAurora(t);
  const d=ax.getImageData(0,0,cols,rows).data;
  for(let c=0;c<cols;c++){const j=(ridgeRow[c]*cols+c)*4;tint[c*3]=d[j]*.32;tint[c*3+1]=d[j+1]*.32;tint[c*3+2]=d[j+2]*.32}
  for(let r=0;r<rows;r++){
   for(let c=0;c<cols;c++){
    const i=r*cols+c,K=kind[i],b=i*3;let R=base[b],G=base[b+1],B=base[b+2];
    if(K===0){const j=i*4;R+=d[j];G+=d[j+1];B+=d[j+2]}
    else if(K===2){const j=mi[i]*4;R+=d[j]*.45;G+=d[j+1]*.45;B+=d[j+2]*.45}
    else{const s=K===3?.9:snow[i],k=c*3;R+=tint[k]*s;G+=tint[k+1]*s;B+=tint[k+2]*s}
    const th=thr[i]*(K===0?40:30);out[i]=pick(R+th,G+th,B+th);
   }
  }
  ctx.putImageData(img,0,0);
 }
 let raf=0,last=0,vis=true;const t0=performance.now();
 const loop=now=>{raf=0;if(document.hidden||rm.matches||!vis)return;if(now-last>=66){last=now;frame((now-t0)/1000+toff)}raf=requestAnimationFrame(loop)};
 const start=()=>{if(!raf&&!rm.matches)raf=requestAnimationFrame(loop)};
 const redraw=()=>{if(build()){frame(rm.matches?toff:(performance.now()-t0)/1000+toff);start()}};
 let rt=0,lastW=0,lastH=0;
 const ro=new ResizeObserver(()=>{const w=bg.clientWidth,h=bg.clientHeight;if(w===lastW&&Math.abs(h-lastH)<2)return;const first=!lastW;lastW=w;lastH=h;clearTimeout(rt);rt=setTimeout(redraw,first?0:120)});
 ro.observe(bg);
 const io=new IntersectionObserver(es=>{vis=es[0].isIntersecting;if(vis)start()});
 io.observe(bg);
 document.addEventListener('visibilitychange',start);
 rm.addEventListener?.('change',redraw);
}
