export const finishes={
  subtle:{gradient:.32,glow:.14,shadow:.22,border:.51,radius:12,glass:.03,cobalt:.47},
  balanced:{gradient:.67,glow:.29,shadow:.48,border:.67,radius:14,glass:.07,cobalt:.72},
  expressive:{gradient:.92,glow:.52,shadow:.74,border:.87,radius:16,glass:.11,cobalt:.95},
};
export const identityRanges={gradient:[0,1,.01],glow:[0,.6,.01],shadow:[0,1,.01],
  border:[.25,1,.01],radius:[8,16,1],glass:[0,.12,.01],cobalt:[.25,1,.01]};
export const identityOptions={graphite:'Graphite & Petroleum',original:'Original'};
export const fontOptions={current:'Fonte atual',geist:'Geist',inter:'Inter'};
export const identityDefault={name:'graphite',finish:'balanced',font:'geist',integrated:true,...finishes.balanced};
export const referencePageAppearance={density:18,radius:8,shadow:1,surface:'clean',palette:'mixed',hero:'gradient',duration:740,motion:1,stagger:28,
  frame:'original',frameGap:10,frameRadius:20,contentRadius:18,contentPadding:20,shellShadow:.5,surfaceContrast:.5,sidebarTint:.4,
  navigation:'connected',tabActiveSize:30,tabInactiveSize:14,tabCurve:18,tabSpeed:560,
  sidebarPalette:'corporateSapphire',sidebarFinish:'liquidGlass',sidebarCustomColor:'#507DB4',sidebarBlueIntensity:.65,sidebarBrightness:.35,
  sidebarGradientIntensity:.82,sidebarGradientDirection:135,sidebarTransparency:.2,sidebarGlow:.72,sidebarReflections:.68,sidebarBlur:12,
  sidebarShadow:.64,sidebarRadius:18,sidebarHighlight:.86,sidebarHighlightExtent:.78,sidebarHighlightDirection:0,sidebarHighlightBlur:18,
  sidebarMarkerColor:'#B9D9FF',sidebarMarkerSize:7,sidebarMarkerDistance:9,sidebarSpeed:430,sidebarMarker:true};
const pageRanges={density:[8,27],radius:[0,8],duration:[200,1200],motion:[0,2],stagger:[0,80],
  frameGap:[8,12],frameRadius:[18,24],contentRadius:[16,20],contentPadding:[16,24],shellShadow:[0,1],surfaceContrast:[0,1],sidebarTint:[0,1],
  tabActiveSize:[28,34],tabInactiveSize:[12,16],tabCurve:[10,28],tabSpeed:[350,750],
  sidebarBlueIntensity:[0,1],sidebarBrightness:[0,1],sidebarGradientIntensity:[0,1],sidebarGradientDirection:[0,360],sidebarTransparency:[0,.45],
  sidebarGlow:[0,1],sidebarReflections:[0,1],sidebarBlur:[0,24],sidebarShadow:[0,1],sidebarRadius:[4,24],sidebarHighlight:[0,1],
  sidebarHighlightExtent:[.4,1],sidebarHighlightDirection:[0,360],sidebarHighlightBlur:[0,48],sidebarMarkerSize:[4,12],sidebarMarkerDistance:[3,18],sidebarSpeed:[180,800]};
const pageEnums={theme:['light','dark'],shadow:[0,1,2],surface:['clean','tonal'],palette:['mixed','blue','warm'],hero:['gradient','ink','soft-hero'],frame:['original','petroleum'],navigation:['connected','classic'],
  sidebarPalette:['corporateSapphire','petroleumObsidian','deepAtlantic'],sidebarFinish:['original','deepGradient','frostedGlass','liquidGlass']};
const pageColors=new Set(['sidebarCustomColor','sidebarMarkerColor']);

export function validatePageAppearance(source){
  if(!source||Object.getPrototypeOf(source)!==Object.prototype)throw new TypeError('Aparência da página inválida.');
  const out={};
  for(const [key,value] of Object.entries(source)){
    const range=pageRanges[key], allowed=pageEnums[key];
    const validColor=pageColors.has(key)&&typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
    const validBoolean=key==='sidebarMarker'&&typeof value==='boolean';
    if(!(range?Number.isFinite(value)&&value>=range[0]&&value<=range[1]:allowed?.includes(value)||validColor||validBoolean))throw new TypeError('Controle da página inválido.');
    out[key]=value;
  }
  return out;
}

export function validateIdentity(source){
  if(!source||Object.getPrototypeOf(source)!==Object.prototype)throw new TypeError('Identidade visual inválida.');
  const out={...identityDefault};
  for(const [key,value] of Object.entries(source)){
    const limits=Object.hasOwn(identityRanges,key)?identityRanges[key]:null;
    const allowed=key==='name'?Object.keys(identityOptions):key==='finish'?Object.keys(finishes):
      key==='font'?Object.keys(fontOptions):key==='theme'?['light','dark']:null;
    if(!(limits?Number.isFinite(value)&&value>=limits[0]&&value<=limits[1]:
      allowed?allowed.includes(value):key==='integrated'&&typeof value==='boolean'))throw new TypeError('Controle de identidade inválido.');
    out[key]=value;
  }
  return out;
}

export function readIdentity(source){
  try{return validateIdentity(source)}catch{return {...identityDefault}}
}

export function shortPeriodWidth(count,available){
  return count>0&&count<=5?Math.max(42,Math.min(available-78,count*86)):null;
}
