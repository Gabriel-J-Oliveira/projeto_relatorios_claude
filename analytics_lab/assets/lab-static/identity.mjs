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
export const sidebarPalettes={
  corporateSapphire:'Corporate Sapphire',corporateSteel:'Corporate Steel',sapphireMetal:'Sapphire Metal',
  petroleumObsidian:'Petroleum Obsidian',deepAtlantic:'Deep Atlantic',
};
export const sidebarFinishes={liquidGlass:'Liquid Glass',anodizedMetal:'Anodized Metal',lateralSweep:'Lateral Sweep',satin:'Satin',matte:'Matte'};
export const sidebarDefaults={sidebarPalette:'corporateSapphire',sidebarFinish:'liquidGlass'};
export const sidebarMarkerSpeed=570;
const legacySidebarFinishes={deepGradient:'liquidGlass',frostedGlass:'satin',sapphireSweep:'lateralSweep',original:'matte'};
export function normalizeSidebarFinish(value){
  return Object.hasOwn(legacySidebarFinishes,value)?legacySidebarFinishes[value]:value;
}
export function readPagePreferences(source){
  const {sidebarPalette,sidebarFinish,...rest}=source??{};
  for(const key of Object.keys(rest))if(key.startsWith('sidebar')&&key!=='sidebarTint')delete rest[key];
  const finish=normalizeSidebarFinish(sidebarFinish);
  return {...rest,
    sidebarPalette:Object.hasOwn(sidebarPalettes,sidebarPalette)?sidebarPalette:sidebarDefaults.sidebarPalette,
    sidebarFinish:Object.hasOwn(sidebarFinishes,finish)?finish:sidebarDefaults.sidebarFinish};
}
export const referencePageAppearance={density:18,radius:8,shadow:1,surface:'clean',palette:'mixed',hero:'gradient',duration:740,motion:1,stagger:28,
  frame:'original',frameGap:10,frameRadius:20,contentRadius:18,contentPadding:20,shellShadow:.5,surfaceContrast:.5,sidebarTint:.4,
  navigation:'connected',tabActiveSize:30,tabInactiveSize:14,tabCurve:18,tabSpeed:560,
  ...sidebarDefaults};
const pageRanges={density:[8,27],radius:[0,8],duration:[200,1200],motion:[0,2],stagger:[0,80],
  frameGap:[8,12],frameRadius:[18,24],contentRadius:[16,20],contentPadding:[16,24],shellShadow:[0,1],surfaceContrast:[0,1],sidebarTint:[0,1],
  tabActiveSize:[28,34],tabInactiveSize:[12,16],tabCurve:[10,28],tabSpeed:[350,750],
  sidebarBlueIntensity:[0,1],sidebarBrightness:[0,1],sidebarGradientIntensity:[0,1],sidebarGradientDirection:[0,360],sidebarTransparency:[0,.45],
  sidebarGlow:[0,1],sidebarReflections:[0,1],sidebarBlur:[0,24],sidebarShadow:[0,1],sidebarRadius:[4,24],sidebarHighlight:[0,1],
  sidebarSweepLightExtent:[0,1],sidebarSweepLightIntensity:[0,1],sidebarSweepLightSoftness:[0,.8],sidebarSweepLightDirection:[0,360],
  sidebarSweepDarkExtent:[0,1],sidebarSweepDarkIntensity:[0,1],sidebarSweepDarkSoftness:[0,.8],sidebarSweepDarkDirection:[0,360],
  sidebarHighlightExtent:[.4,1],sidebarHighlightDirection:[0,360],sidebarHighlightBlur:[0,48],sidebarMarkerSize:[4,12],sidebarMarkerDistance:[3,18],sidebarSpeed:[180,800]};
const pageEnums={theme:['light','dark'],shadow:[0,1,2],surface:['clean','tonal'],palette:['mixed','blue','warm'],hero:['gradient','ink','soft-hero'],frame:['original','petroleum'],navigation:['connected','classic'],
  sidebarPalette:Object.keys(sidebarPalettes),sidebarFinish:Object.keys(sidebarFinishes)};
const pageColors=new Set(['sidebarCustomColor','sidebarMarkerColor','sidebarSweepLightStart','sidebarSweepLightEnd','sidebarSweepDarkStart','sidebarSweepDarkEnd']);

export function validatePageAppearance(source){
  if(!source||Object.getPrototypeOf(source)!==Object.prototype)throw new TypeError('Aparência da página inválida.');
  const out={};
  for(const [key,input] of Object.entries(source)){
    const value=key==='sidebarFinish'?normalizeSidebarFinish(input):input;
    const range=Object.hasOwn(pageRanges,key)?pageRanges[key]:null, allowed=Object.hasOwn(pageEnums,key)?pageEnums[key]:null;
    const validColor=pageColors.has(key)&&typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
    const validBoolean=key==='sidebarMarker'&&typeof value==='boolean';
    if(!(range?Number.isFinite(value)&&value>=range[0]&&value<=range[1]:allowed?.includes(value)||validColor||validBoolean))throw new TypeError('Controle da página inválido.');
    if(!key.startsWith('sidebar')||['sidebarTint','sidebarPalette','sidebarFinish'].includes(key))out[key]=value;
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
