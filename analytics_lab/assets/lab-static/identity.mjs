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
  navigation:'connected',tabActiveSize:30,tabInactiveSize:14,tabCurve:18,tabSpeed:560};
const pageRanges={density:[8,27],radius:[0,8],duration:[200,1200],motion:[0,2],stagger:[0,80],
  frameGap:[8,12],frameRadius:[18,24],contentRadius:[16,20],contentPadding:[16,24],shellShadow:[0,1],surfaceContrast:[0,1],sidebarTint:[0,1],
  tabActiveSize:[28,34],tabInactiveSize:[12,16],tabCurve:[10,28],tabSpeed:[350,750]};
const pageEnums={theme:['light','dark'],shadow:[0,1,2],surface:['clean','tonal'],palette:['mixed','blue','warm'],hero:['gradient','ink','soft-hero'],frame:['original','petroleum'],navigation:['connected','classic']};

export function validatePageAppearance(source){
  if(!source||Object.getPrototypeOf(source)!==Object.prototype)throw new TypeError('Aparência da página inválida.');
  const out={};
  for(const [key,value] of Object.entries(source)){
    const range=pageRanges[key], allowed=pageEnums[key];
    if(!(range?Number.isFinite(value)&&value>=range[0]&&value<=range[1]:allowed?.includes(value)))throw new TypeError('Controle da página inválido.');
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
